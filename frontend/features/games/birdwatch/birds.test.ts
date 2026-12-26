/** @jest-environment node */

import { Interface } from "ethers/lib/utils";
import {
    OBSERVATIONS,
    batch,
    checkObservation,
    observeData,
    readBirds,
    readBirdSnapshot,
} from "./birds";

// Stand in for the long deployed bytecodes only. Exercise the real ABI codec,
// event signatures, proxy checks, canonical references and batch decoder.
const mockRuntime: Record<string, string> = {
    "0x6001":
        "0x8ffd8408031cf90a8ebc2f0b8ec396e775f67a525b32a4a52f5b2dbddbc64e63",
    "0x6002":
        "0x25ccd1bbc3af2decfc6eb1d69c2b990b6542d09c6c3288bf39b32dbb2aad46d1",
    "0x6003":
        "0x7c2812e4a032d3ac27cbc5e5924d879b508c7178e12238bbbd9eb61480f1d334",
};
jest.mock("ethers/lib/utils", () => {
    const original = jest.requireActual("ethers/lib/utils");
    return {
        ...original,
        keccak256: (data: string) =>
            mockRuntime[data] ?? original.keccak256(data),
    };
});

const birds = "0x75de5bc35248026fabcb2382cf322bc79dfd1a8c";
const observations = "0xcf24e99e8706ff84f90e92e73ad644a1e17beb45";
const obsCode = "0xd790524b095835ff806e844b9f454440ae551ba9";
const birdsCode = "0x7e6af0854f86a4607c687b55375eee5f6a516bbb";
const zero = "0x" + "00".repeat(20);
const owner = "0x" + "ab".repeat(20);
const txHash = "0x" + "10".repeat(32);
const quoted = "0x" + "11".repeat(32);
const mined = "0x" + "12".repeat(32);
const signal = new AbortController().signal;
const fee = 441_540_000_000_000n;
const sighting = {
    block: 100,
    bird: 7,
    sanctuary: 2,
    fee,
    name: "Sparrow",
    place: "Lake",
};
const word = (v: number | bigint | string) =>
    v.toString(16).replace(/^0x/, "").padStart(64, "0");
const input = "0xca749478" + word(2) + word(7) + word(fee);
const abi = new Interface([
    "function birdsNFT() view returns(address)",
    "function observer() view returns(address)",
    "function observationFee() view returns(uint256)",
    "function getAllPositions() view returns(bool[],uint8[],bool[],bool[],uint8[])",
    "function getTokenNames(uint256[]) view returns(string[])",
    "event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)",
    "event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] values)",
    "event ObservationRecorded(address indexed observer,uint8 indexed sanctuaryId,uint8 indexed birdId,uint64 observedEpoch,uint8 nextOccupant)",
]);
const minedAt = {
    blockHash: mined,
    blockNumber: "0x65",
    transactionHash: txHash,
};
function event(name: string, index: number, ...args: unknown[]) {
    return {
        ...minedAt,
        address: observations,
        removed: false,
        logIndex: "0x" + index.toString(16),
        ...abi.encodeEventLog(abi.getEvent(name), args),
    };
}

type RequestRow = { method: string; params: any[]; id: number };
const oldFetch = global.fetch;
afterEach(() => {
    global.fetch = oldFetch;
});
function setup() {
    const home = Array(100).fill(true),
        locations = Array(100).fill(0);
    const enabled = Array(10).fill(false),
        occupied = Array(10).fill(false),
        ids = Array(10).fill(0);
    home[6] = false;
    locations[6] = 2;
    enabled[1] = enabled[2] = occupied[1] = true;
    ids[1] = 7;
    const tx = {
        ...minedAt,
        hash: txHash,
        chainId: "0x1",
        from: owner,
        to: observations,
        input,
        value: "0x" + fee.toString(16),
    };
    const mint = event("TransferSingle", 3, owner, zero, owner, 107, 1);
    const recorded = event("ObservationRecorded", 4, owner, 2, 7, 109, 21);
    const receipt = {
        ...minedAt,
        from: owner,
        to: observations,
        logs: [mint, recorded],
        status: "0x1",
    };
    const state = {
        fee,
        home,
        locations,
        enabled,
        occupied,
        ids,
        labels: [" Sparrow\u202e ", "Lake"],
        tx,
        receipt,
        mint,
        recorded,
        chain: "0x1",
        head: "0x66",
        timestamp: Math.floor(Date.now() / 1000),
        observer: observations,
        code: {
            [birds]: "0x6001",
            [observations]: "0x6001",
            [obsCode]: "0x6002",
            [birdsCode]: "0x6003",
        },
        storage: { [birds]: birdsCode, [observations]: obsCode },
        calls: [] as RequestRow[],
        nameIds: [] as number[],
        duplicate: false,
        reorg: false,
    };
    function resolve({ method, params }: RequestRow) {
        const address =
            typeof params[0] === "string" ? params[0].toLowerCase() : "";
        switch (method) {
            case "eth_chainId":
                return state.chain;
            case "eth_getBlockByNumber":
                return {
                    hash: quoted,
                    number: "0x64",
                    timestamp: "0x" + state.timestamp.toString(16),
                };
            case "eth_blockNumber":
                return state.head;
            case "eth_getTransactionByHash":
                return state.tx;
            case "eth_getTransactionReceipt":
                return state.receipt;
            case "eth_getStorageAt":
                expect(params[1]).toBe(
                    "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc"
                );
                return "0x" + word(state.storage[address]);
            case "eth_getCode":
                return state.code[address];
            case "eth_call": {
                const { name, args } = abi.parseTransaction(params[0]);
                expect(params[0].to.toLowerCase()).toBe(
                    ["observationFee", "birdsNFT"].includes(name)
                        ? observations
                        : birds
                );
                if (name === "getTokenNames")
                    state.nameIds = args[0].map(Number);
                const results = {
                    birdsNFT: [birds],
                    observer: [state.observer],
                    observationFee: [state.fee],
                    getAllPositions: [home, locations, enabled, occupied, ids],
                    getTokenNames: [state.labels],
                };
                return abi.encodeFunctionResult(name, results[name]);
            }
            default:
                throw Error("unexpected method " + method);
        }
    }
    global.fetch = jest.fn(async (url: string, opts: RequestInit) => {
        expect(url).toBe("https://ethereum-rpc.publicnode.com");
        expect(opts).toMatchObject({
            method: "POST",
            credentials: "omit",
            redirect: "error",
            referrerPolicy: "no-referrer",
        });
        const rows: RequestRow[] = JSON.parse(String(opts.body));
        state.calls.push(...rows);
        const replies = rows.map((row) => ({
            jsonrpc: "2.0",
            id: state.duplicate ? 0 : row.id,
            ...(state.reorg && row.method === "eth_getCode"
                ? { error: { code: -32000 } }
                : { result: resolve(row) }),
        }));
        return { ok: true, json: async () => replies.reverse() } as Response;
    }) as typeof fetch;
    return state;
}
type State = ReturnType<typeof setup>;
function expectPinned(state: State, hash: string) {
    const reads = state.calls.filter((row) =>
        ["eth_call", "eth_getCode", "eth_getStorageAt"].includes(row.method)
    );
    expect(reads.length).toBeGreaterThanOrEqual(8);
    for (const row of reads)
        expect(row.params.at(-1)).toEqual({
            blockHash: hash,
            requireCanonical: true,
        });
}

test("quotes only occupied enabled sanctuaries and binds code, names and price to one block", async () => {
    const state = setup();
    expect(OBSERVATIONS.toLowerCase()).toBe(observations);
    expect(await readBirds(signal)).toEqual([sighting]);
    expect(await readBirdSnapshot(signal)).toEqual({
        block: 100,
        time: state.timestamp,
        rows: [sighting],
    });
    expect(state.nameIds).toEqual([7, 1002]);
    expectPinned(state, quoted);
    expect(observeData(sighting)).toBe(input);
});

test("handles fallback names, the last token and an empty world", async () => {
    const state = setup();
    state.enabled[9] = state.occupied[9] = true;
    state.home[99] = false;
    state.locations[99] = 10;
    state.ids[9] = 100;
    state.labels.push("", "\u0000");
    expect((await readBirds(signal))[1]).toEqual({
        ...sighting,
        bird: 100,
        sanctuary: 10,
        name: "Bird #100",
        place: "Sanctuary #10",
    });
    expect(state.nameIds).toEqual([7, 1002, 100, 1010]);
    state.occupied.fill(false);
    state.ids.fill(0);
    state.home.fill(true);
    state.locations.fill(0);
    expect(await readBirds(signal)).toEqual([]);
    expect(await readBirdSnapshot(signal)).toEqual({
        block: 100,
        time: state.timestamp,
        rows: [],
    });
});

test.each([
    { fee: 99_999_999_999_999n },
    { fee: 10_000_000_000_000_001n },
    { bird: 101 },
    { bird: 0 },
    { bird: 1.5 },
    { sanctuary: 0 },
    { sanctuary: 11 },
    { block: 0 },
])("refuses invalid calldata for %p", (change) => {
    expect(() => observeData({ ...sighting, ...change })).toThrow();
});
const badStates: [string, (s: State) => void][] = [
    ["stale head", (s) => (s.timestamp -= 100)],
    ["future head", (s) => (s.timestamp += 60)],
    ["wrong chain", (s) => (s.chain = "0xa")],
    ["different proxy", (s) => (s.code[birds] = "0x6003")],
    [
        "implementation slot changed",
        (s) => (s.storage[observations] = birdsCode),
    ],
    ["new code", (s) => (s.code[obsCode] = "0x6009")],
    ["wrong observer", (s) => (s.observer = owner)],
    ["duplicate batch ID", (s) => (s.duplicate = true)],
    ["reorg", (s) => (s.reorg = true)],
    ["disabled sanctuary", (s) => (s.enabled[1] = false)],
    ["wrong bird location", (s) => (s.locations[6] = 9)],
    ["wrong number of names", (s) => s.labels.pop()],
    ["invalid fee", (s) => (s.fee = 0n)],
];
test.each(badStates)("rejects %s", async (_, change) => {
    change(setup());
    await expect(readBirds(signal)).rejects.toThrow();
});

test("does not forward a wallet operation or an aborted read", async () => {
    setup();
    const abort = new AbortController();
    abort.abort();
    await expect(readBirds(abort.signal)).rejects.toThrow();
    await expect(
        batch(signal, [["eth_sendRawTransaction", []]])
    ).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
});

const verify = () => checkObservation(sighting, owner, txHash, signal);
test("requires a direct observe, exactly one ERC-1155 mint and the matching observation at two confirmations", async () => {
    const state = setup();
    state.receipt.logs.unshift({ ...state.mint, address: birds });
    await expect(verify()).resolves.toBe("confirmed");
    expectPinned(state, mined);
});
test("an observation in the newest block is only called included, and only once it has been verified", async () => {
    const state = setup();
    state.head = "0x65";
    await expect(verify()).resolves.toBe("included");
    expectPinned(state, mined);
    // A node that is one block behind, or a mint that isn't theirs.
    state.reorg = true;
    await expect(verify()).resolves.toBe("pending");
    state.reorg = false;
    state.mint.topics[3] = "0x" + word(birds);
    await expect(verify()).resolves.toBe("pending");
    state.head = "0x66";
    await expect(verify()).rejects.toThrow();
});
test("a cancelled look at the newest block isn't an answer", async () => {
    const state = setup();
    state.head = "0x65";
    const abort = new AbortController();
    const send = global.fetch as jest.Mock;
    const real = send.getMockImplementation();
    let calls = 0;
    send.mockImplementation((...args) => {
        if (++calls === 2) abort.abort();
        return real(...args);
    });
    await expect(
        checkObservation(sighting, owner, txHash, abort.signal)
    ).rejects.toThrow();
});
test("only a mined, confirmed revert for this exact transaction is failed", async () => {
    const state = setup();
    const { receipt, tx } = state;
    state.receipt = null;
    await expect(verify()).resolves.toBe("pending");
    state.tx = null;
    await expect(verify()).resolves.toBe("unknown");
    state.tx = tx;
    state.receipt = receipt;
    state.head = "0x65";
    receipt.status = "0x0";
    receipt.logs = [];
    await expect(verify()).resolves.toBe("pending");
    state.head = "0x66";
    await expect(verify()).resolves.toBe("failed");
    state.tx.from = birds;
    await expect(verify()).rejects.toThrow();
});

const badReceipts: [string, (s: State) => void][] = [
    ["different hash", (s) => (s.receipt.transactionHash = quoted)],
    ["different chain", (s) => (s.tx.chainId = "0xa")],
    ["different sender", (s) => (s.tx.from = birds)],
    ["different contract", (s) => (s.tx.to = birds)],
    ["incorrect value", (s) => (s.tx.value = "0x1")],
    ["different calldata", (s) => (s.tx.input += "00")],
    ["mismatched blocks", (s) => (s.tx.blockHash = quoted)],
    ["unknown status", (s) => (s.receipt.status = "0x2")],
    ["reverted with logs", (s) => (s.receipt.status = "0x0")],
    ["proxy upgrade", (s) => (s.storage[birds] = obsCode)],
    ["noncanonical block", (s) => (s.reorg = true)],
    ["removed mint", (s) => (s.mint.removed = true)],
    ["other transaction", (s) => (s.recorded.transactionHash = quoted)],
    ["foreign mint", (s) => (s.mint.address = birds)],
    ["not minted by player", (s) => (s.mint.topics[1] = "0x" + word(birds))],
    ["transferred, not minted", (s) => (s.mint.topics[2] = "0x" + word(owner))],
    ["different recipient", (s) => (s.mint.topics[3] = "0x" + word(birds))],
    ["wrong pair", (s) => (s.mint.data = "0x" + word(7) + word(1))],
    ["wrong quantity", (s) => (s.mint.data = "0x" + word(107) + word(2))],
    ["extra mint", (s) => s.receipt.logs.push(s.mint)],
    [
        "batch transfer",
        (s) =>
            s.receipt.logs.push(
                event("TransferBatch", 5, owner, owner, birds, [107], [1])
            ),
    ],
    ["missing event", (s) => s.receipt.logs.pop()],
    ["out of order", (s) => (s.recorded.logIndex = "0x2")],
    ["wrong observer", (s) => (s.recorded.topics[1] = "0x" + word(birds))],
    ["wrong sanctuary", (s) => (s.recorded.topics[2] = "0x" + word(1))],
    ["wrong bird", (s) => (s.recorded.topics[3] = "0x" + word(8))],
    [
        "malformed epoch",
        (s) => (s.recorded.data = "0x" + word(1n << 64n) + word(1)),
    ],
    [
        "malformed next occupant",
        (s) => (s.recorded.data = "0x" + word(109) + word(101)),
    ],
];
test.each(badReceipts)(
    "leaves settlement unconfirmed for %s",
    async (_, change) => {
        change(setup());
        await expect(verify()).rejects.toThrow();
    }
);
