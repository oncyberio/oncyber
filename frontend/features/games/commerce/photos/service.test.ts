/** @jest-environment node */
import { utils } from "ethers";
import { mintingDesk, PATIENCE } from "./desk";
import {
    COLLECTION_OWNER,
    collectionAbi,
    ethereum,
    minterWallet,
} from "./ethereum";
import { payments } from "./payment";
import { ORDER_LIFETIME } from "./photo";
import { rpc } from "./rpc";
import { photoService, Refusal } from "./service";
import { DAILY, photoStore } from "./store";
import { OUSD, PHOTO_PRICE, RECIPIENT } from "../mainnet/terms";
import artifact from "./collection.json";

const secret = "a secret that only this test knows, forty+";
// All simulated servers have the same signer, but independent desks and RPCs.
const signer = minterWallet(secret);
const minter = signer.address;
const account = "GoogleAccount";
const payer = utils.getAddress("0x" + "a1".repeat(20));
const own = utils.getAddress("0x" + "b2".repeat(20));
const file = "bafkrei" + "c".repeat(52);
const image = "bafybei" + "d".repeat(52);
const gwei = 1_000_000_000n;
const eth = 1_000_000_000n * gwei;
const word = (hex: string) =>
    "0x" + hex.slice(2).toLowerCase().padStart(64, "0");
const hex = (n: number | bigint) => "0x" + n.toString(16);

// Both networks and the ledger, small enough to read, strict enough to
// refuse what the real ones refuse. Time only passes when somebody waits.
function world() {
    let time = 1_790_000_000_000;
    const now = () => time;
    const events: { at: number; run: () => void }[] = [];
    function pass(ms: number) {
        const end = time + ms;
        for (;;) {
            events.sort((a, b) => a.at - b.at);
            if (!events.length || events[0].at > end) break;
            const event = events.shift();
            time = Math.max(time, event.at);
            event.run();
        }
        time = end;
    }
    const later = (ms: number, run: () => void) =>
        events.push({ at: time + ms, run });

    // Ethereum: one wallet, one collection, a waiting room and a miner.
    const chain = {
        base: gwei / 10n,
        balance: 0n,
        count: 0,
        collection: "",
        about: "",
        allowed: true,
        photos: new Map<string, { id: string; to: string; file: string }>(),
        waiting: new Map<number, utils.UnsignedTransaction & any>(),
        taken: [] as any[],
        failed: 0,
    };
    function perform(tx: any, dry = false) {
        if (!tx.to) {
            if (!tx.data.startsWith(artifact.bytecode)) return "bytecode";
            if (dry) return;
            const [owner, about] = utils.defaultAbiCoder.decode(
                ["address", "string"],
                "0x" + tx.data.slice(artifact.bytecode.length)
            );
            if (owner !== COLLECTION_OWNER) throw Error("owner");
            chain.collection = utils.getContractAddress({
                from: minter,
                nonce: tx.nonce,
            });
            chain.about = about;
            return;
        }
        if (tx.to !== chain.collection) return "nobody there";
        const [to, order, name] = collectionAbi.decodeFunctionData(
            "mint",
            tx.data
        );
        if (!chain.allowed) return "NotAMinter";
        if (chain.photos.has(order)) return "AlreadyMinted";
        if (!dry)
            chain.photos.set(order, {
                id: String(chain.photos.size + 1),
                to,
                file: name,
            });
    }
    function mine() {
        for (;;) {
            const tx = chain.waiting.get(chain.count);
            if (!tx || tx.maxFeePerGas.toBigInt() < chain.base) return;
            chain.waiting.delete(chain.count++);
            chain.taken.push(tx);
            if (perform(tx)) chain.failed++;
        }
    }
    function mainnet(method: string, params: any[]) {
        const refuse = (message: string, code = -32000) => {
            throw { code, message };
        };
        switch (method) {
            case "eth_chainId":
                return "0x1";
            case "eth_getCode":
                return params[0] === chain.collection ? "0x60" : "0x";
            case "eth_getBalance":
                return hex(params[0] === minter ? chain.balance : 0n);
            case "eth_getTransactionCount":
                return hex(chain.count);
            case "eth_getBlockByNumber":
                return { baseFeePerGas: hex(chain.base) };
            case "eth_maxPriorityFeePerGas":
                return hex(gwei / 50n);
            case "eth_estimateGas": {
                const why = perform({ ...params[0], nonce: 0 }, true);
                if (why) refuse("execution reverted: " + why, 3);
                return hex(params[0].to ? 184_000 : 1_404_755);
            }
            case "eth_call": {
                const { to, data } = params[0];
                if (to !== chain.collection) return "0x";
                const call = collectionAbi.parseTransaction({ data });
                return collectionAbi.encodeFunctionResult(call.name, [
                    call.name === "minters"
                        ? chain.allowed && call.args[0] === minter
                        : chain.photos.get(call.args[0])?.id ?? 0,
                ]);
            }
            case "eth_sendRawTransaction": {
                const tx = utils.parseTransaction(params[0]);
                const before = chain.waiting.get(tx.nonce);
                if (tx.from !== minter || tx.chainId !== 1) refuse("invalid");
                if (tx.nonce < chain.count) refuse("nonce too low");
                if (before?.hash === tx.hash) refuse("already known");
                if (
                    before &&
                    (tx.maxFeePerGas.toBigInt() * 10n <
                        before.maxFeePerGas.toBigInt() * 11n ||
                        tx.maxPriorityFeePerGas.toBigInt() * 10n <
                            before.maxPriorityFeePerGas.toBigInt() * 11n)
                )
                    refuse("replacement transaction underpriced");
                if (
                    tx.gasLimit.toBigInt() * tx.maxFeePerGas.toBigInt() >
                    chain.balance
                )
                    refuse("insufficient funds for gas * price + value");
                chain.waiting.set(tx.nonce, tx);
                return tx.hash;
            }
        }
        throw Error(method);
    }

    // Tempo: half a second a block, and final at once.
    const genesis = time;
    const height = () => Math.floor((time - genesis) / 500) + 1000;
    const receipts = new Map<string, any>();
    function transfer(
        order: string,
        { units = PHOTO_PRICE, to = RECIPIENT, token = OUSD, ok = true } = {}
    ) {
        const hash = utils.id(order + receipts.size + time);
        const log = {
            address: token.toLowerCase(),
            topics: [
                utils.id("TransferWithMemo(address,address,uint256,bytes32)"),
                word(payer),
                word(to),
                order,
            ],
            data: word(hex(units)),
            transactionHash: hash,
        };
        return {
            hash,
            /** In a block from now on. */
            land() {
                receipts.set(hash, {
                    block: height(),
                    receipt: {
                        blockNumber: hex(height()),
                        status: ok ? "0x1" : "0x0",
                        logs: ok ? [log] : [],
                    },
                });
            },
        };
    }
    function tempo(method: string, params: any[]) {
        switch (method) {
            case "eth_chainId":
                return hex(4217);
            case "eth_blockNumber":
                return hex(height());
            case "eth_getBlockByNumber":
                return { timestamp: hex(Math.floor(time / 1000)) };
            case "eth_getTransactionReceipt":
                return receipts.get(params[0])?.receipt ?? null;
            case "eth_getLogs": {
                const [{ address, topics, fromBlock, toBlock }] = params;
                if (Number(toBlock) > height() || toBlock - fromBlock > 9_999)
                    throw { code: -32005, message: "range" };
                return [...receipts.values()]
                    .filter(
                        ({ block }) =>
                            block >= Number(fromBlock) &&
                            block <= Number(toBlock)
                    )
                    .flatMap(({ receipt }) => receipt.logs)
                    .filter(
                        (log) =>
                            log.address === address.toLowerCase() &&
                            topics.every(
                                (t: string | null, i: number) =>
                                    t === null || t === log.topics[i]
                            )
                    );
            }
        }
        throw Error(method);
    }

    // Addresses that serve them, each with a switch.
    const down = new Set<string>();
    const urls: Record<string, (method: string, params: any[]) => unknown> = {
        "https://rpc.tempo.xyz": tempo,
        "https://first.example/key": mainnet,
        "https://second.example": mainnet,
    };
    const asked: string[] = [];
    const fetch = jest.fn(async (url: string, init: any) => {
        const { method, params } = JSON.parse(init.body);
        asked.push(new URL(url).host + " " + method);
        // Everyone else gets a turn, as on a real network.
        await new Promise((done) => setImmediate(done));
        if (down.has(url) || down.has(method)) throw TypeError("fetch failed");
        let body: object;
        try {
            body = { result: urls[url](method, params) };
        } catch (error) {
            if (error instanceof Error) throw error;
            body = { error };
        }
        return { ok: true, json: async () => ({ jsonrpc: "2.0", ...body }) };
    });

    const ledger = firestore();
    /** A server. Any number of them can be at work. */
    function server(options = {}) {
        const mainnetRpc = ethereum(
            rpc(["https://first.example/key", "https://second.example"], 1)
        );
        const store = photoStore(ledger.db as any, now);
        return photoService({
            mayCreate: true,
            secret,
            ethereum: mainnetRpc,
            payments: payments(rpc(["https://rpc.tempo.xyz"], 4217)),
            desk: mintingDesk(
                mainnetRpc,
                signer,
                store.desk(minter),
                now
            ),
            orders: store.orders,
            keep: async () => ({ image, file }),
            about: async () => "ipfs://about",
            now,
            wait: async (ms) => pass(ms),
            ...options,
        });
    }
    return {
        ...{ chain, mine, pass, later, transfer, down, asked, ledger },
        ...{ server, fetch, now },
        seconds: () => Math.floor(time / 1000),
        /** The collection exists and photos can be sold. */
        async open() {
            chain.balance = eth / 100n;
            const service = server();
            await service.tend();
            mine();
            pass(21_000);
            return service;
        },
    };
}

// As much of Firestore as the store uses.
function firestore() {
    const docs = new Map<string, any>();
    const write = (id: string, data: any) =>
        docs.set(id, JSON.parse(JSON.stringify(data)));
    const snapshot = (id: string) => {
        const data = docs.get(id);
        return {
            exists: !!data,
            data: () => data && JSON.parse(JSON.stringify(data)),
            get: (field: string) => data?.[field],
        };
    };
    const tick = () => new Promise((done) => setImmediate(done));
    const ref = (id: string) => ({
        id,
        async get() {
            await tick();
            return snapshot(id);
        },
        async create(data: any) {
            if (docs.has(id)) throw Error("exists");
            write(id, data);
        },
        async update(data: any) {
            if (!docs.has(id)) throw Error("missing");
            write(id, { ...docs.get(id), ...data });
        },
    });
    const query = (field: string, max: number) => {
        const rows = [...docs.values()]
            .filter((d) => typeof d[field] === "number" && d[field] <= max)
            .sort((a, b) => a[field] - b[field]);
        return {
            orderBy: () => ({
                limit: (n: number) => ({
                    get: async () => ({
                        docs: rows.slice(0, n).map((d) => ({ data: () => d })),
                    }),
                }),
            }),
        };
    };
    // One at a time: whoever reads a document first makes the others wait.
    let turn: Promise<unknown> = Promise.resolve();
    function runTransaction(work: (tx: any) => Promise<any>) {
        const mine = turn.then(async () => {
            const writes: [string, any][] = [];
            const get = async ({ id }: { id: string }) => {
                await tick();
                return snapshot(id);
            };
            const result = await work({
                get,
                getAll: (...refs: { id: string }[]) =>
                    Promise.all(refs.map(get)),
                set: ({ id }: { id: string }, data: any) =>
                    writes.push([id, data]),
            });
            writes.forEach(([id, data]) => write(id, data));
            return result;
        });
        turn = mine.catch(() => {});
        return mine;
    }
    return {
        docs,
        db: {
            collection: () => ({
                doc: ref,
                where: (field: string, _: string, max: number) =>
                    query(field, max),
            }),
            runTransaction,
        },
    };
}

let w: ReturnType<typeof world>;
const original = global.fetch;
beforeEach(() => {
    w = world();
    global.fetch = w.fetch as any;
});
afterEach(() => {
    global.fetch = original;
});
const make = (service = w.server(), who = account, to?: string) =>
    service.create(who, "png", { score: 230, cans: 19 }, Promise.resolve(to));

test("no collection is started before that is allowed", async () => {
    const service = w.server({ mayCreate: false });
    w.chain.balance = eth / 100n;
    expect(await service.stand()).toEqual({
        ready: false,
        cents: 200,
        minter,
        waiting: false,
    });
    await service.tend();
    expect(w.chain.waiting.size).toBe(0);
    expect(w.chain.taken).toHaveLength(0);
});

test("discovering a collection does not open a disabled photo shop", async () => {
    await w.open();
    const closed = w.server({ mayCreate: false });
    expect((await closed.stand()).ready).toBe(false);
    await expect(make(closed)).rejects.toEqual(new Refusal("closed"));
    expect(w.chain.waiting.size).toBe(0);
});

test("the collection starts by itself once there is ETH for it", async () => {
    const service = w.server();
    expect(await service.stand()).toEqual({
        ready: false,
        cents: 200,
        minter,
        waiting: false,
    });
    await service.tend();
    expect(w.chain.waiting.size).toBe(0);

    w.chain.balance = eth / 100n;
    w.pass(21_000);
    expect(await service.stand()).toMatchObject({
        ready: false,
        waiting: true,
    });
    // Everybody in the park may ask for it at once.
    await Promise.all([service.tend(), w.server().tend(), w.server().tend()]);
    expect(w.chain.waiting.size).toBe(1);
    w.mine();
    w.pass(21_000);
    const collection = utils.getContractAddress({ from: minter, nonce: 0 });
    expect(await service.stand()).toEqual({
        ready: true,
        cents: 200,
        minter,
        collection,
        waiting: false,
    });
    expect(w.chain.about).toBe("ipfs://about");
    await service.tend();
    await w.server().tend();
    expect(w.chain.waiting.size).toBe(0);
    expect(w.chain.taken).toHaveLength(1);
});

test("a photo is paid for once and lands in the wallet that paid", async () => {
    const service = await w.open();
    const order = await make(service);
    expect(order).toEqual({
        order: expect.stringMatching(/^0x[0-9a-f]{64}$/),
        state: "open",
        expires: w.seconds() + ORDER_LIFETIME,
    });
    const sent = w.transfer(order.order);
    const sending = { transaction: sent.hash, expires: w.seconds() + 30 };
    // The page says what it is about to send. The payment lands after that.
    w.later(900, sent.land);
    expect(await service.follow(account, order.order, sending)).toEqual({
        ...order,
        state: "paid",
    });
    expect(w.chain.waiting.size).toBe(1);
    w.mine();
    expect(await service.follow(account, order.order)).toEqual({
        ...order,
        state: "minted",
        token: "1",
        collection: w.chain.collection,
    });
    expect([...w.chain.photos]).toEqual([
        [order.order, { id: "1", to: payer, file }],
    ]);
});

test("an account with a wallet of its own gets the photo there", async () => {
    const service = await w.open();
    const order = await make(service, account, own.toLowerCase());
    expect(order.to).toBe(own);
    const sent = w.transfer(order.order);
    sent.land();
    await service.follow(account, order.order, {
        transaction: sent.hash,
        expires: w.seconds() + 30,
    });
    w.mine();
    expect(w.chain.photos.get(order.order).to).toBe(own);
});

test("many servers asking at once still make one photo of one order", async () => {
    await w.open();
    const order = await make();
    const sent = w.transfer(order.order);
    sent.land();
    const sending = { transaction: sent.hash, expires: w.seconds() + 30 };
    await Promise.all(
        Array.from({ length: 6 }, () =>
            w.server().follow(account, order.order, sending)
        )
    );
    expect(w.chain.waiting.size).toBe(1);
    w.mine();
    await Promise.all(
        Array.from({ length: 6 }, () => w.server().follow(account, order.order))
    );
    expect(w.chain.waiting.size).toBe(0);
    expect(w.chain.photos.size).toBe(1);
    expect(w.chain.failed).toBe(0);
});

// Nine real signatures and sender checks can take longer than Jest's
// five seconds on a shared runner. The simulated lease clock stays fixed.
test("a crowd is served in order, without a lost number", async () => {
    await w.open();
    const orders = await Promise.all(
        Array.from({ length: 8 }, (_, i) => make(w.server(), "visitor-" + i))
    );
    const states = await Promise.all(
        orders.map(({ order }, i) => {
            const sent = w.transfer(order);
            sent.land();
            return w.server().follow("visitor-" + i, order, {
                transaction: sent.hash,
                expires: w.seconds() + 30,
            });
        })
    );
    expect(states.every(({ state }) => state === "paid")).toBe(true);
    // Whoever found the desk taken for too long is served by the next visitor.
    for (let i = 0; i < 6 && w.chain.photos.size < 8; i++) {
        w.mine();
        w.pass(21_000);
        await w.server().tend();
    }
    expect(w.chain.photos.size).toBe(8);
    expect(w.chain.failed).toBe(0);
    expect(w.chain.taken.map((tx) => tx.nonce)).toEqual(
        Array.from({ length: 9 }, (_, i) => i)
    );
}, 30_000);

test("a server that stops at the desk holds the others up for seconds only", async () => {
    const service = await w.open();
    const order = await make(service);
    const sent = w.transfer(order.order);
    sent.land();
    const desk = photoStore(w.ledger.db as any, w.now).desk(minter);
    const stopped = await desk.sit();
    expect(await desk.sit()).toBeUndefined();
    const sending = { transaction: sent.hash, expires: w.seconds() + 60 };
    expect(await service.follow(account, order.order, sending)).toMatchObject({
        state: "paid",
    });
    expect(w.chain.waiting.size).toBe(0);
    w.pass(9_000);
    await service.follow(account, order.order);
    expect(w.chain.waiting.size).toBe(1);
    // It comes back to life, too late to write over what others did.
    await expect(stopped.write([])).rejects.toThrow("desk");
    w.mine();
    expect(w.chain.photos.size).toBe(1);
});

test("a photo goes out even if nobody comes back for it", async () => {
    const service = await w.open();
    const order = await make(service);
    const sent = w.transfer(order.order);
    // The network to Ethereum is gone just when the payment lands.
    sent.land();
    w.down.add("eth_sendRawTransaction");
    await service.follow(account, order.order, {
        transaction: sent.hash,
        expires: w.seconds() + 30,
    });
    expect(w.chain.waiting.size).toBe(0);
    w.down.clear();
    w.pass(PATIENCE + 1000);
    // Somebody else walks into the park.
    expect((await service.stand()).waiting).toBe(true);
    await w.server().tend();
    w.mine();
    expect(w.chain.photos.get(order.order).to).toBe(payer);
    expect(w.chain.taken).toHaveLength(2);
});

test("a payment that the page never mentioned is found by its order", async () => {
    const service = await w.open();
    const order = await make(service);
    w.pass(60_000);
    w.transfer(order.order).land();
    // Nobody looks before the order is closed, then someone looks once.
    w.pass(60_000);
    await service.tend();
    expect(w.chain.waiting.size).toBe(0);
    w.pass(ORDER_LIFETIME * 1000 + 61_000);
    await service.tend();
    w.mine();
    expect(w.chain.photos.has(order.order)).toBe(true);
});

test("an order that nobody pays for is looked at once and then let go", async () => {
    const service = await w.open();
    await make(service);
    w.pass(ORDER_LIFETIME * 1000 + 121_000);
    expect((await service.stand()).waiting).toBe(true);
    await service.tend();
    w.pass(21_000);
    expect((await service.stand()).waiting).toBe(false);
    expect(w.chain.waiting.size).toBe(0);
});

test("a dear moment on Ethereum makes a photo late, not lost", async () => {
    const service = await w.open();
    const order = await make(service);
    const sent = w.transfer(order.order);
    sent.land();
    await service.follow(account, order.order, {
        transaction: sent.hash,
        expires: w.seconds() + 30,
    });
    const [first] = w.chain.waiting.values();
    w.chain.base = gwei;
    w.mine();
    expect(w.chain.photos.size).toBe(0);
    w.pass(PATIENCE + 1000);
    await service.follow(account, order.order);
    const [second] = w.chain.waiting.values();
    expect(second.hash).not.toBe(first.hash);
    expect(second.nonce).toBe(first.nonce);
    expect(second.data).toBe(first.data);
    w.mine();
    expect(w.chain.photos.size).toBe(1);
    expect(w.chain.taken).toHaveLength(2);
});

test("a payment that runs out leaves the order open for another try", async () => {
    const service = await w.open();
    const order = await make(service);
    const lost = w.transfer(order.order);
    const expires = w.seconds() + 5;
    const open = await service.follow(account, order.order, {
        transaction: lost.hash,
        expires,
    });
    // Over, and the page is told so: nothing was charged.
    expect(open).toEqual(order);
    const sent = w.transfer(order.order);
    sent.land();
    expect(
        await service.follow(account, order.order, {
            transaction: sent.hash,
            expires: w.seconds() + 30,
        })
    ).toMatchObject({ state: "paid" });
});

test("while nobody can tell yet, the page hears just that", async () => {
    const service = await w.open();
    const order = await make(service);
    const slow = w.transfer(order.order);
    const sending = { transaction: slow.hash, expires: w.seconds() + 60 };
    expect(await service.follow(account, order.order, sending)).toEqual({
        ...order,
        sending: true,
    });
    slow.land();
    expect(await service.follow(account, order.order)).toMatchObject({
        state: "paid",
    });
});

test.each([
    ["turned down by the network", { ok: false }],
    ["too little", { units: PHOTO_PRICE - 1n }],
    ["to somebody else", { to: own }],
    ["in another currency", { token: own }],
])("no photo for a payment that is %s", async (_, terms) => {
    const service = await w.open();
    const order = await make(service);
    const sent = w.transfer(order.order, terms);
    sent.land();
    expect(
        await service.follow(account, order.order, {
            transaction: sent.hash,
            expires: w.seconds() + 30,
        })
    ).toEqual(order);
    expect(w.chain.waiting.size).toBe(0);
});

test("nobody can use another payment, another's order or a made-up one", async () => {
    const service = await w.open();
    const [mine, theirs] = [await make(service), await make(service, "other")];
    const sent = w.transfer(theirs.order);
    sent.land();
    const sending = { transaction: sent.hash, expires: w.seconds() + 30 };
    expect(await service.follow(account, mine.order, sending)).toEqual(mine);
    await expect(
        service.follow(account, theirs.order, sending)
    ).rejects.toEqual(new Refusal("order"));
    await expect(
        service.follow(account, utils.id("no such order"))
    ).rejects.toEqual(new Refusal("order"));

    // Someone who could write in the ledger, but doesn't know the secret.
    const row = [...w.ledger.docs.values()].find((d) => d.order === mine.order);
    const forged = utils.id("forged");
    w.ledger.docs.set("luna_photo_" + forged, {
        ...row,
        order: forged,
        paid: { from: own, transaction: sent.hash },
        photoNext: 1,
    });
    await expect(service.follow(account, forged)).rejects.toEqual(
        new Refusal("order")
    );
    w.pass(21_000);
    await service.tend();
    // Even a payment written into a real order isn't believed.
    Object.assign(row, { paid: { from: own, transaction: sent.hash } });
    w.ledger.docs.set("luna_photo_" + mine.order, { ...row, photoNext: 1 });
    w.pass(21_000);
    await service.tend();
    expect(w.chain.waiting.size).toBe(0);
});

test("a photo that a replaced block took back is made again", async () => {
    const service = await w.open();
    const order = await make(service);
    const sent = w.transfer(order.order);
    sent.land();
    await service.follow(account, order.order, {
        transaction: sent.hash,
        expires: w.seconds() + 30,
    });
    w.mine();
    expect(await service.follow(account, order.order)).toMatchObject({
        state: "minted",
    });
    w.chain.photos.clear();
    w.chain.count--;
    w.pass(5 * 60_000 + 21_000);
    await service.tend();
    w.mine();
    expect(w.chain.photos.has(order.order)).toBe(true);
    w.pass(21_000);
    await service.tend();
    w.pass(5 * 60_000 + 21_000);
    await service.tend();
    w.pass(21_000);
    expect((await service.stand()).waiting).toBe(false);
});

test("nothing is sold that couldn't be made", async () => {
    const service = await w.open();
    const closed = async () => {
        w.pass(21_000);
        expect((await service.stand()).ready).toBe(false);
        await expect(make(service)).rejects.toEqual(new Refusal("closed"));
    };
    w.chain.base = 5n * gwei;
    await closed();
    w.chain.base = gwei / 10n;
    w.chain.balance = gwei;
    await closed();
    w.chain.balance = eth / 100n;
    w.chain.allowed = false;
    await closed();
    w.chain.allowed = true;
    w.pass(21_000);
    expect((await service.stand()).ready).toBe(true);
    const orders = w.ledger.docs.size;
    await expect(
        w
            .server({ keep: () => Promise.reject(Error("print")) })
            .create(account, "", { score: 1, cans: 1 }, Promise.resolve(own))
    ).rejects.toEqual(new Refusal("print"));
    // Only the day's two counters.
    expect(w.ledger.docs.size).toBe(orders + 2);
});

test("an account can ask for so many photos a day", async () => {
    const service = await w.open();
    for (let i = 0; i < DAILY.each; i++) await make(service);
    await expect(make(service)).rejects.toEqual(new Refusal("limit"));
    await expect(make(service, "other")).resolves.toBeTruthy();
    w.pass(86_400_000);
    await expect(make(service)).resolves.toBeTruthy();
});

test("a second address answers when the first can't, or is another network", async () => {
    w.down.add("https://first.example/key");
    const service = await w.open();
    expect((await service.stand()).ready).toBe(true);
    expect(w.asked.some((a) => a.startsWith("second"))).toBe(true);

    const other = rpc(["https://rpc.tempo.xyz", "https://second.example"], 1);
    expect(Number(await other.call("eth_getTransactionCount", [minter]))).toBe(
        1
    );
    expect(w.asked).not.toContain("rpc.tempo.xyz eth_getTransactionCount");
    // Neither plain addresses nor empty settings are used.
    await expect(
        rpc([undefined, "", "http://second.example"], 1).call("eth_chainId")
    ).rejects.toThrow("network");
});

test("the collection is never started twice, even with another secret", async () => {
    w.chain.balance = eth;
    w.chain.collection = own;
    const service = w.server({ collection: own });
    expect(await service.stand()).toMatchObject({
        collection: own,
        waiting: false,
    });
    await service.tend();
    expect(w.chain.waiting.size).toBe(0);
});
