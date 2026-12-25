import { Interface, keccak256 } from "ethers/lib/utils";
import { BIRDS, OBSERVATIONS, deployments } from "./contracts";
export { OBSERVATIONS } from "./contracts";

export type Sighting = Readonly<{
    sanctuary: number;
    bird: number;
    name: string;
    place: string;
    fee: bigint;
    block: number;
}>;

const rpc = "https://ethereum-rpc.publicnode.com";
const slot =
    "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const proxyHash =
    "0x8ffd8408031cf90a8ebc2f0b8ec396e775f67a525b32a4a52f5b2dbddbc64e63";
const abi = new Interface([
    "function birdsNFT() view returns(address)",
    "function observer() view returns(address)",
    "function observationFee() view returns(uint256)",
    "function getAllPositions() view returns(bool[],uint8[],bool[],bool[],uint8[])",
    "function getTokenNames(uint256[]) view returns(string[])",
    "function observe(uint8 sanctuaryId,uint8 expectedBirdId,uint256 maxFeeWei) payable",
    "event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)",
    "event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] values)",
    "event ObservationRecorded(address indexed observer,uint8 indexed sanctuaryId,uint8 indexed birdId,uint64 observedEpoch,uint8 nextOccupant)",
]);
const zero = "0x" + "0".repeat(64);
const topic = (value: string) =>
    "0x" + value.slice(2).toLowerCase().padStart(64, "0");
const unsigned = (n: bigint | number) =>
    "0x" + n.toString(16).padStart(64, "0");
const hash = (s: unknown): s is string =>
    typeof s === "string" && /^0x[0-9a-fA-F]{64}$/.test(s) && s !== zero;
const matches = (s: unknown, t: string) =>
    typeof s === "string" && s.toLowerCase() === t.toLowerCase();
const validFee = (fee: bigint) =>
    typeof fee === "bigint" &&
    fee >= 100_000_000_000_000n &&
    fee <= 10_000_000_000_000_000n;
const pair = (n: number, max: number) =>
    Number.isSafeInteger(n) && n >= 1 && n <= max;
function check(condition: unknown): asserts condition {
    if (!condition) throw Error("unconfirmed");
}
function quantity(hex: unknown) {
    check(
        typeof hex === "string" && /^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(hex)
    );
    return BigInt(hex);
}
type Read = [string, unknown[]];
type Block = { blockHash: string; requireCanonical: true };

// One fixed public endpoint and no wallet calls. JSON-RPC batch replies may
// arrive out of order, so match by ID and refuse partial or duplicate replies.
const publicReads = new Set([
    "eth_chainId",
    "eth_getBlockByNumber",
    "eth_blockNumber",
    "eth_call",
    "eth_getCode",
    "eth_getBalance",
    "eth_getStorageAt",
    "eth_getTransactionByHash",
    "eth_getTransactionReceipt",
]);
export async function batch(signal: AbortSignal, reads: Read[]) {
    signal.throwIfAborted();
    check(
        reads.length > 0 &&
            reads.length <= 10 &&
            reads.every(([method]) => publicReads.has(method))
    );
    const response = await fetch(rpc, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
            reads.map(([method, params], id) => ({
                jsonrpc: "2.0",
                method,
                id,
                params,
            }))
        ),
        signal,
    });
    if (!response.ok) throw Error("network");
    const replies = await response.json();
    signal.throwIfAborted();
    check(Array.isArray(replies) && replies.length === reads.length);
    const sorted = new Array(reads.length);
    for (const row of replies) {
        check(
            row?.jsonrpc === "2.0" &&
                Number.isInteger(row.id) &&
                row.id >= 0 &&
                row.id < reads.length &&
                !Object.hasOwn(sorted, row.id) &&
                !row.error &&
                Object.hasOwn(row, "result")
        );
        sorted[row.id] = row.result;
    }
    return sorted;
}

function call(
    block: Block,
    to: string,
    name: string,
    args: unknown[] = []
): Read {
    return [
        "eth_call",
        [{ to, data: abi.encodeFunctionData(name, args) }, block],
    ];
}

function decode(name: string, raw: unknown) {
    check(
        typeof raw === "string" &&
            /^0x[0-9a-f]+$/i.test(raw) &&
            raw.length < 65536
    );
    const decoded = abi.decodeFunctionResult(name, raw);
    check(matches(abi.encodeFunctionResult(name, decoded), raw));
    return decoded;
}

// EIP-1898 binds code, storage and reads to one canonical block hash.
async function pinned(signal: AbortSignal, block: Block, reads: Read[] = []) {
    const checks: Read[] = [];
    for (const { proxy, implementation } of deployments) {
        checks.push(
            ["eth_getCode", [proxy, block]],
            ["eth_getStorageAt", [proxy, slot, block]],
            ["eth_getCode", [implementation, block]]
        );
    }
    const data = await batch(signal, [
        ...checks,
        call(block, OBSERVATIONS, "birdsNFT"),
        call(block, BIRDS, "observer"),
        ...reads,
    ]);
    for (const item of deployments) {
        const [proxy, stored, implementation] = data.splice(0, 3);
        check(
            typeof proxy === "string" &&
                keccak256(proxy) === proxyHash &&
                matches(stored, topic(item.implementation)) &&
                typeof implementation === "string" &&
                keccak256(implementation) === item.hash
        );
    }
    check(
        matches(data.shift(), topic(BIRDS)) &&
            matches(data.shift(), topic(OBSERVATIONS))
    );
    return data;
}

// Names are presentation only. A token owner can rename a bird.
function label(text: unknown, fallback: string) {
    check(typeof text === "string");
    const clean = text
        .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "")
        .trim();
    return clean && clean.length <= 64 ? clean : fallback;
}

export async function readBirds(signal: AbortSignal): Promise<Sighting[]> {
    return (await readBirdSnapshot(signal)).rows;
}

// Keep the canonical block even when a park has no occupants. A valid
// empty flock and a failed read have different meanings to the renderer.
export async function readBirdSnapshot(signal: AbortSignal) {
    const [chain, head] = await batch(signal, [
        ["eth_chainId", []],
        ["eth_getBlockByNumber", ["latest", false]],
    ]);
    check(chain === "0x1" && hash(head?.hash));
    const number = Number(quantity(head.number));
    check(Number.isSafeInteger(number) && number > 0);
    const time = Number(quantity(head.timestamp));
    const age = Math.floor(Date.now() / 1000) - time;
    check(Number.isSafeInteger(time) && time > 0 && age >= -30 && age < 90);
    const block: Block = { blockHash: head.hash, requireCanonical: true };
    const [feeData, positions] = await pinned(signal, block, [
        call(block, OBSERVATIONS, "observationFee"),
        call(block, BIRDS, "getAllPositions"),
    ]);
    const fee = quantityWord(feeData);
    check(validFee(fee));
    const [home, locations, enabled, occupied, birds] = decode(
        "getAllPositions",
        positions
    );
    check(
        home.length === 100 &&
            locations.length === 100 &&
            enabled.length === 10 &&
            occupied.length === 10 &&
            birds.length === 10
    );
    const pairs: { bird: number; sanctuary: number }[] = [];
    for (let i = 0; i < 10; i++) {
        const bird = birds[i],
            sanctuary = i + 1;
        if (!occupied[i]) {
            check(bird === 0);
            continue;
        }
        check(
            enabled[i] &&
                pair(bird, 100) &&
                !home[bird - 1] &&
                locations[bird - 1] === sanctuary
        );
        pairs.push({ bird, sanctuary });
    }
    if (!pairs.length) return { block: number, time, rows: [] as Sighting[] };
    const ids = pairs.flatMap(({ bird, sanctuary }) => [
        bird,
        1000 + sanctuary,
    ]);
    const [names] = await batch(signal, [
        call(block, BIRDS, "getTokenNames", [ids]),
    ]);
    const [labels] = decode("getTokenNames", names);
    check(labels.length === ids.length);
    const rows = pairs.map(({ bird, sanctuary }, i) =>
        Object.freeze({
            bird,
            sanctuary,
            fee,
            block: number,
            name: label(labels[i * 2], "Bird #" + bird),
            place: label(labels[i * 2 + 1], "Sanctuary #" + sanctuary),
        })
    );
    return { block: number, time, rows };
}

function quantityWord(raw: unknown) {
    check(typeof raw === "string" && /^0x[0-9a-f]{64}$/i.test(raw));
    return BigInt(raw);
}

// ParticipationToken mints to msg.sender. The player must call observe
// directly. Its strict bird and fee checks protect against a changed scene.
export function observeData(s: Sighting): `0x${string}` {
    check(
        pair(s?.sanctuary, 10) &&
            pair(s.bird, 100) &&
            validFee(s.fee) &&
            Number.isSafeInteger(s.block) &&
            s.block > 0
    );
    return abi.encodeFunctionData("observe", [
        s.sanctuary,
        s.bird,
        s.fee,
    ]) as `0x${string}`;
}

function verifyEvents(s: Sighting, owner: string, receipt: any) {
    const events = receipt.logs.filter((log: any) =>
        matches(log?.address, OBSERVATIONS)
    );
    const single = abi.getEventTopic("TransferSingle"),
        recorded = abi.getEventTopic("ObservationRecorded");
    const relevant = events.filter((log: any) => {
        check(
            Array.isArray(log.topics) &&
                !matches(log.topics[0], abi.getEventTopic("TransferBatch"))
        );
        return (
            matches(log.topics[0], single) || matches(log.topics[0], recorded)
        );
    });
    check(relevant.length === 2);
    const [mint, observation] = relevant;
    for (const log of relevant) {
        check(
            log.removed === false &&
                matches(log.transactionHash, receipt.transactionHash) &&
                matches(log.blockHash, receipt.blockHash) &&
                log.blockNumber === receipt.blockNumber &&
                log.topics.length === 4
        );
    }
    check(quantity(mint.logIndex) < quantity(observation.logIndex));
    const id = (s.sanctuary - 1) * 100 + s.bird;
    check(
        matches(mint.topics[0], single) &&
            matches(mint.topics[1], topic(owner)) &&
            mint.topics[2] === zero &&
            matches(mint.topics[3], topic(owner)) &&
            matches(mint.data, unsigned(id) + unsigned(1).slice(2))
    );
    check(
        matches(observation.topics[0], recorded) &&
            matches(observation.topics[1], topic(owner)) &&
            matches(observation.topics[2], unsigned(s.sanctuary)) &&
            matches(observation.topics[3], unsigned(s.bird)) &&
            typeof observation.data === "string" &&
            /^0x[0-9a-f]{128}$/i.test(observation.data) &&
            BigInt(observation.data.slice(0, 66)) < 1n << 64n &&
            BigInt("0x" + observation.data.slice(66)) <= 100n
    );
}

export type Observed =
    | "unknown"
    | "pending"
    | "included"
    | "confirmed"
    | "failed";

// "included" is a verified observation in the newest block. That block can
// still be replaced, though it hardly ever is, so it is enough to tell the
// visitor and one block short of enough to write down. "unknown" is one that
// Ethereum hasn't heard of, which is normal for the first seconds.
export async function checkObservation(
    sighting: Sighting,
    owner: string,
    txHash: string,
    signal: AbortSignal
): Promise<Observed> {
    const s = { ...sighting };
    const input = observeData(s);
    check(
        typeof owner === "string" &&
            /^0x[0-9a-f]{40}$/i.test(owner) &&
            topic(owner) !== zero &&
            hash(txHash)
    );
    const [chain, head, tx, receipt] = await batch(signal, [
        ["eth_chainId", []],
        ["eth_blockNumber", []],
        ["eth_getTransactionByHash", [txHash]],
        ["eth_getTransactionReceipt", [txHash]],
    ]);
    check(chain === "0x1");
    if (receipt === null) return tx === null ? "unknown" : "pending";
    check(
        matches(tx?.hash, txHash) &&
            matches(receipt?.transactionHash, txHash) &&
            tx.chainId === "0x1" &&
            matches(tx.from, owner) &&
            matches(tx.to, OBSERVATIONS) &&
            matches(receipt.from, owner) &&
            matches(receipt.to, OBSERVATIONS) &&
            matches(tx.input, input) &&
            quantity(tx.value) === s.fee &&
            hash(receipt.blockHash) &&
            matches(tx.blockHash, receipt.blockHash) &&
            tx.blockNumber === receipt.blockNumber &&
            Array.isArray(receipt.logs)
    );
    const number = quantity(receipt.blockNumber);
    check(number > BigInt(s.block));
    async function verify() {
        await pinned(signal, {
            blockHash: receipt.blockHash,
            requireCanonical: true,
        });
        if (receipt.status === "0x0") {
            check(receipt.logs.length === 0);
            return "failed";
        }
        check(receipt.status === "0x1");
        verifyEvents(s, owner, receipt);
        return "confirmed";
    }
    if (quantity(head) > number) return verify();
    // Another node may not have this block yet. The next look decides.
    const early = await verify().catch(() => "pending");
    signal.throwIfAborted();
    return early === "confirmed" ? "included" : "pending";
}

export async function hasDeliveredEth(
    owner: string,
    wei: bigint,
    signal: AbortSignal
) {
    if (!/^0x[0-9a-f]{40}$/i.test(owner) || wei <= 0n) return false;
    const [chain, balance] = await batch(signal, [
        ["eth_chainId", []],
        ["eth_getBalance", [owner, "latest"]],
    ]);
    return chain === "0x1" && quantity(balance) >= wei;
}
