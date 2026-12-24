import { address, MAX_CAP, same } from "../commerce/mainnet/terms";
import type { PrivyFunding, SwapReceipt, SwapStatus } from "./privySwap";

export type SwapRecord = Readonly<{
    receipt: SwapReceipt;
    status: SwapStatus["status"];
    delivered?: bigint;
    gas?: bigint;
}>;

function key(owner: string) {
    if (!address(owner)) throw Error("storage");
    return "oncyber:tempo:birds-privy-swap:v1:" + owner.toLowerCase();
}
const action = (s: unknown): s is string =>
    typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const validReference = (s: unknown): s is string =>
    typeof s === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        s
    );
function amount(raw: unknown) {
    if (typeof raw !== "string" || !/^(0|[1-9]\d{0,77})$/.test(raw))
        throw Error("storage");
    const n = BigInt(raw);
    if (n >= 1n << 256n) throw Error("storage");
    return n;
}

// Only receipt fields are recoverable. Never serialize a quote, signed
// payload, session grant or instruction to resubmit a swap.
function encode({ receipt, status, delivered, gas }: SwapRecord) {
    const { owner, units, output, reference, started, actionId } = receipt;
    return JSON.stringify({
        receipt: {
            owner,
            units: units.toString(),
            output: output.toString(),
            reference,
            started,
            actionId,
        },
        status,
        delivered: delivered?.toString(),
        gas: gas?.toString(),
    });
}
function decode(owner: string, raw: string): SwapRecord {
    if (typeof raw !== "string" || raw.length > 1024) throw Error("storage");
    const { receipt: r, status, delivered, gas } = JSON.parse(raw);
    const units = amount(r.units);
    const output = amount(r.output);
    if (
        !same(owner, r.owner) ||
        units === 0n ||
        units > MAX_CAP ||
        output === 0n ||
        output > 10n ** 16n ||
        !validReference(r.reference) ||
        !Number.isSafeInteger(r.started) ||
        r.started <= 0 ||
        (r.actionId !== undefined && !action(r.actionId)) ||
        !["pending", "failed", "rejected", "delivered"].includes(status)
    )
        throw Error("storage");
    const receipt: SwapReceipt = Object.freeze({
        owner: r.owner,
        units,
        output,
        reference: r.reference,
        started: r.started,
        actionId: r.actionId,
    });
    const record: SwapRecord = Object.freeze({
        receipt,
        status,
        delivered: status === "delivered" ? amount(delivered) : undefined,
        gas:
            status === "delivered" && gas !== undefined
                ? amount(gas)
                : undefined,
    });
    if (
        (status === "delivered" && (!receipt.actionId || !record.delivered)) ||
        encode(record) !== raw
    )
        throw Error("storage");
    return record;
}

export function swapRecord(owner: string): SwapRecord | undefined {
    try {
        const raw = localStorage.getItem(key(owner));
        if (raw !== null) return decode(owner, raw);
    } catch {
        throw Error("storage");
    }
}
function save(record: SwapRecord): SwapRecord {
    try {
        const owner = record.receipt.owner;
        const name = key(owner);
        const raw = encode(record);
        const checked = decode(owner, raw);
        localStorage.setItem(name, raw);
        if (localStorage.getItem(name) !== raw) throw Error("storage");
        return checked;
    } catch {
        throw Error("storage");
    }
}

// Under the wallet lock, persist the reference before the request. A lost
// response can be looked up by reference even if no action ID was received.
export function recordSwap(quote: PrivyFunding): SwapRecord {
    const { owner, recipient, units, output, estimated, expires, reference } =
        quote;
    if (!validReference(reference)) throw Error("scope");
    const previous = swapRecord(owner);
    if (
        previous?.status === "pending" ||
        previous?.receipt.reference.toLowerCase() === reference.toLowerCase()
    )
        throw Error("pending");
    if (
        quote.provider !== "privy" ||
        recipient !== owner ||
        quote.destination !== 1 ||
        typeof units !== "bigint" ||
        typeof quote.fee !== "bigint" ||
        quote.fee < 0n ||
        units + quote.fee > MAX_CAP ||
        typeof output !== "bigint" ||
        typeof estimated !== "bigint" ||
        estimated < output
    )
        throw Error("scope");
    const started = Date.now();
    if (!Number.isSafeInteger(expires) || expires <= Math.floor(started / 1000))
        throw Error("expired");
    return save({
        receipt: { owner, units, output, reference, started },
        status: "pending",
    });
}

function pending(record: SwapRecord): SwapRecord {
    const r = record.receipt;
    const live = swapRecord(r.owner);
    if (
        live?.status !== "pending" ||
        record.status !== "pending" ||
        record.delivered !== undefined ||
        record.gas !== undefined ||
        Object.entries(live.receipt).some(
            ([k, v]) => r[k as keyof SwapReceipt] !== v
        )
    )
        throw Error("pending");
    return live;
}
export function attachAction(record: SwapRecord, actionId: string): SwapRecord {
    const live = pending(record);
    const { receipt } = live;
    if (!action(actionId)) throw Error("storage");
    if (receipt.actionId === actionId) return live;
    if (receipt.actionId) throw Error("pending");
    return save({ receipt: { ...receipt, actionId }, status: "pending" });
}
export function finishSwap(record: SwapRecord, result: SwapStatus): SwapRecord {
    const live = pending(record);
    const { receipt } = live;
    if (result.status === "pending") return live;
    if (result.status === "failed" || result.status === "rejected")
        return save({ receipt, status: result.status });
    if (
        result.status !== "delivered" ||
        !action(result.actionId) ||
        typeof result.output !== "bigint" ||
        (result.gas !== undefined && typeof result.gas !== "bigint")
    )
        throw Error("storage");
    if (receipt.actionId && receipt.actionId !== result.actionId)
        throw Error("pending");
    // Record the actual ETH received independently of the quote minimum.
    return save({
        receipt: { ...receipt, actionId: result.actionId },
        status: "delivered",
        delivered: result.output,
        gas: result.gas,
    });
}
