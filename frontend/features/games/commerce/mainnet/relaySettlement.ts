import { id } from "ethers/lib/utils";
import { routeBody } from "./relayRoutes";
import { DEPOSITORY } from "./relayOrder";
import { withScreenDeadline } from "./screen";
import {
    CHAIN,
    MAX_CAP,
    MAX_DRINK_FEE,
    OUSD,
    RECIPIENT,
    address,
    hash,
    same,
} from "./terms";

// A saved receipt can request a lookup, never another purchase.
export type RelayReceipt = Readonly<{
    owner: string;
    recipient: string;
    destination: 1;
    output: bigint;
    units: bigint;
    fee: bigint;
    orderId: string;
    requestId: string;
    transaction: string;
}>;

type Settlement =
    | { status: "delivered"; fee: bigint; destinationTx: string }
    | { status: "pending" | "refund" };

// Only these public RPCs can supply settlement evidence. Neither an order,
// the response from Relay nor the game can choose an endpoint.
const rpcUrls = new Map([
    [CHAIN, "https://rpc.tempo.xyz"],
    [1, "https://ethereum-rpc.publicnode.com"],
]);

const feeManager = "0xfeec000000000000000000000000000000000000";
const transfer = id("Transfer(address,address,uint256)");
const memoTransfer = id("TransferWithMemo(address,address,uint256,bytes32)");
const deposited = id("RelayErc20Deposit(address,address,uint256,bytes32)");
const ownerOf = id("ownerOf(uint256)").slice(0, 10);
const zero = "0x" + "0".repeat(64);
const consecutiveTransfer = id(
    "ConsecutiveTransfer(uint256,uint256,address,address)"
);
const word = (value: string) => value.slice(2).toLowerCase().padStart(64, "0");
const indexed = (value: string) => "0x" + word(value);
const sameHash = (a: unknown, b: string) =>
    hash(a) && a.toLowerCase() === b.toLowerCase();

function check(condition: unknown): asserts condition {
    if (!condition) throw Error("unconfirmed");
}

async function read(url: string, signal: AbortSignal, body?: string) {
    if (signal.aborted) throw Error("stopped");
    try {
        const response = await fetch(url, {
            method: body ? "POST" : "GET",
            mode: "cors",
            credentials: "omit",
            cache: "no-store",
            redirect: "error",
            referrerPolicy: "no-referrer",
            ...(body && {
                headers: { "Content-Type": "application/json" },
                body,
            }),
            signal,
        });
        if (!response.ok) throw Error("network");
        return await response.json();
    } catch {
        if (signal.aborted) throw Error("stopped");
        throw Error("network");
    }
}

type Log = { address: string; topics: string[]; data: string };
const quantity = (s: unknown): s is string =>
    typeof s === "string" && /^0x(0|[1-9a-f][0-9a-f]{0,15})$/i.test(s);

async function receipt(chain: number, tx: string, signal: AbortSignal) {
    const url = rpcUrls.get(chain);
    check(url);
    async function rpc(method: string, params: unknown[]) {
        const reply = await read(
            url,
            signal,
            JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method,
                params,
            })
        );
        if (reply?.error) throw Error("network");
        check(
            reply?.jsonrpc === "2.0" &&
                reply.id === 1 &&
                Object.hasOwn(reply, "result")
        );
        return reply.result;
    }
    const [network, result] = await Promise.all([
        rpc("eth_chainId", []),
        rpc("eth_getTransactionReceipt", [tx]),
    ]);
    check(network === "0x" + chain.toString(16));
    if (result === null || (chain === CHAIN && result?.status === "pending"))
        return;
    check(
        result?.status === "0x1" &&
            sameHash(result.transactionHash, tx) &&
            address(result.from) &&
            hash(result.blockHash) &&
            quantity(result.blockNumber) &&
            Array.isArray(result.logs)
    );
    let last = -1n;
    const logs: Log[] = [];
    for (const log of result.logs) {
        check(
            log?.removed === false &&
                sameHash(log.transactionHash, tx) &&
                sameHash(log.blockHash, result.blockHash) &&
                log.blockNumber === result.blockNumber &&
                quantity(log.logIndex) &&
                BigInt(log.logIndex) > last &&
                address(log.address) &&
                Array.isArray(log.topics) &&
                log.topics.every(
                    (v: unknown) =>
                        typeof v === "string" && /^0x[0-9a-f]{64}$/i.test(v)
                ) &&
                typeof log.data === "string" &&
                /^0x([0-9a-f]{2})*$/i.test(log.data)
        );
        last = BigInt(log.logIndex);
        logs.push({
            address: log.address,
            topics: log.topics.map((topic: string) => topic.toLowerCase()),
            data: log.data.toLowerCase(),
        });
    }
    return {
        rpc,
        blockNumber: result.blockNumber,
        blockHash: result.blockHash,
        from: result.from,
        feePayer: result.feePayer,
        feeToken: result.feeToken,
        type: result.type,
        logs,
    };
}

function amount(log: Log) {
    check(
        log?.topics.length === 3 &&
            log.topics[0] === transfer &&
            /^0x0{24}[0-9a-f]{40}$/.test(log.topics[1]) &&
            /^0x0{24}[0-9a-f]{40}$/.test(log.topics[2]) &&
            /^0x[0-9a-f]{64}$/.test(log.data)
    );
    return BigInt(log.data);
}

function sourceFee(
    r: RelayReceipt,
    source: Awaited<ReturnType<typeof receipt>>
) {
    check(
        source.type === "0x76" &&
            same(source.from, r.owner) &&
            same(source.feePayer, r.owner) &&
            same(source.feeToken, OUSD)
    );
    // The four fields of RelayErc20Deposit are unindexed. The order ID
    // in this event differs from the request ID in Relay's polling URL.
    // https://docs.relay.link/references/protocol/contracts/evm-depository
    const events = source.logs.filter(
        (log) =>
            log.topics[0] === transfer ||
            log.topics[0] === memoTransfer ||
            same(log.address, DEPOSITORY)
    );
    const [debit, deposit, gas] = events;
    check(
        events.length === 3 &&
            same(debit.address, OUSD) &&
            amount(debit) === r.units &&
            debit.topics[1] === indexed(r.owner) &&
            debit.topics[2] === indexed(DEPOSITORY)
    );
    check(
        same(deposit.address, DEPOSITORY) &&
            deposit.topics.length === 1 &&
            deposit.topics[0] === deposited &&
            deposit.data ===
                "0x" +
                    word(r.owner) +
                    word(OUSD) +
                    r.units.toString(16).padStart(64, "0") +
                    word(r.orderId)
    );
    // Tempo emits the payer's net fee after executing the user's calls.
    const fee = amount(gas);
    check(
        same(gas.address, OUSD) &&
            gas.topics[1] === indexed(r.owner) &&
            gas.topics[2] === indexed(feeManager) &&
            fee > 0n &&
            fee <= r.fee
    );
    return fee;
}

// Native ETH fills may be internal calls. Verify a matching balance
// increase in the canonical fill block as well as the solver status.
async function funded(r: RelayReceipt, tx: string, signal: AbortSignal) {
    const fill = await receipt(1, tx, signal);
    if (!fill) return false;
    const { rpc, blockHash, blockNumber } = fill;
    const block = BigInt(blockNumber);
    if (!block) return false;
    const [head, before, after] = await Promise.all([
        rpc("eth_blockNumber", []),
        rpc("eth_getBalance", [r.owner, "0x" + (block - 1n).toString(16)]),
        rpc("eth_getBalance", [r.owner, { blockHash, requireCanonical: true }]),
    ]);
    const balance = (v: unknown) =>
        typeof v === "string" && /^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(v);
    check(quantity(head) && balance(before) && balance(after));
    return BigInt(head) > block && BigInt(after) - BigInt(before) === r.output;
}
async function settle(
    r: RelayReceipt,
    signal: AbortSignal
): Promise<Settlement> {
    const source = await receipt(CHAIN, r.transaction, signal);
    if (!source) return { status: "pending" };
    const fee = sourceFee(r, source);
    // https://docs.relay.link/references/api/get-intents-status-v3
    // v3 normally does not echo requestId. Query only the validated ID
    // and require both chain IDs and the locally computed transaction hash.
    const result = await read(
        "https://api.relay.link/intents/status/v3?requestId=" + r.requestId,
        signal
    );
    check(
        result &&
            (result.requestId === undefined ||
                sameHash(result.requestId, r.requestId))
    );
    const { status, originChainId, destinationChainId, inTxHashes, txHashes } =
        result;
    // Early responses can omit transaction details. Any details that are
    // present must still describe this route, even while awaiting a refund.
    check(
        (originChainId === undefined || originChainId === CHAIN) &&
            (destinationChainId === undefined ||
                destinationChainId === r.destination) &&
            (inTxHashes === undefined ||
                (Array.isArray(inTxHashes) &&
                    inTxHashes.length <= 1 &&
                    inTxHashes.every((tx: unknown) =>
                        sameHash(tx, r.transaction)
                    ))) &&
            (txHashes === undefined ||
                (Array.isArray(txHashes) && txHashes.every(hash)))
    );
    if (status === "failure") {
        // A failed fill can still be refunded. A failed refund needs review.
        check(!result.refundFailReason || result.refundFailReason === "N/A");
        return { status: "pending" };
    }
    if (["waiting", "depositing", "pending", "submitted"].includes(status))
        return { status: "pending" };
    check(
        originChainId === CHAIN &&
            destinationChainId === r.destination &&
            inTxHashes?.length === 1
    );
    // A reported refund is not delivery and never releases fee headroom.
    if (status === "refund") return { status: "refund" };
    check(
        status === "success" &&
            txHashes?.length === 1 &&
            !sameHash(txHashes[0], r.transaction)
    );
    const destinationTx = txHashes[0];
    if (!(await funded(r, destinationTx, signal))) return { status: "pending" };
    return { status: "delivered", fee, destinationTx };
}

// One bounded, read-only observation. Retries, cancellation and the pending
// journal belong to the caller. Never sign or resubmit from a saved receipt.
export async function checkRelayReceipt(
    receipt: RelayReceipt,
    signal: AbortSignal
): Promise<Settlement> {
    const r = { ...receipt };
    routeBody(r);
    check(
        !same(r.owner, DEPOSITORY) &&
            hash(r.transaction) &&
            hash(r.orderId) &&
            hash(r.requestId) &&
            !sameHash(r.orderId, r.requestId) &&
            typeof r.units === "bigint" &&
            r.fee === MAX_DRINK_FEE &&
            r.units > 0n &&
            r.units + r.fee <= MAX_CAP
    );
    return withScreenDeadline(12000, (abort) => settle(r, abort), signal);
}
