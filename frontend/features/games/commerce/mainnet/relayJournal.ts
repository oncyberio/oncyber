import { hash, same, MAX_CAP, MAX_DRINK_FEE, type Payment } from "./terms";
import { routeBody } from "./relayRoutes";
import type { RelayReceipt } from "./relaySettlement";
import type { RelayQuote } from "./relayOrder";

// Local records are only for recovery. They never become a signed quote or
// a spending permission. Write the computed source hash before broadcasting.
export type RelayRecord = Readonly<{
    receipt: RelayReceipt;
    started: number;
    status: "pending" | "delivered" | "refund";
    destinationTx?: string;
    gas?: bigint;
}>;
const key = (owner: string) =>
    "oncyber:tempo:birds-relay:v1:" + owner.toLowerCase();
const units = (value: unknown) => {
    if (typeof value !== "string" || !/^[1-9]\d{0,16}$/.test(value))
        throw Error("storage");
    return BigInt(value);
};
const sameHash = (a: string, b: string) =>
    hash(a) && hash(b) && a.toLowerCase() === b.toLowerCase();

function decode(owner: string, raw: string): RelayRecord {
    if (typeof raw !== "string" || raw.length > 1500) throw Error("storage");
    const row = JSON.parse(raw);
    const { status, started, destinationTx } = row;
    const r = row.receipt;
    const receipt = Object.freeze({
        owner: r.owner,
        recipient: r.recipient,
        destination: r.destination,
        output: units(r.output),
        units: units(r.units),
        fee: units(r.fee),
        orderId: r.orderId,
        requestId: r.requestId,
        transaction: r.transaction,
    });
    routeBody(receipt);
    const gas = status === "delivered" ? units(row.gas) : undefined;
    if (
        !same(receipt.owner, owner) ||
        !hash(r.transaction) ||
        !hash(r.orderId) ||
        !hash(r.requestId) ||
        sameHash(r.orderId, r.requestId) ||
        !Number.isSafeInteger(started) ||
        started <= 0 ||
        receipt.fee !== MAX_DRINK_FEE ||
        receipt.units + receipt.fee > MAX_CAP ||
        (status === "delivered"
            ? !hash(destinationTx) ||
              sameHash(destinationTx, r.transaction) ||
              gas > receipt.fee
            : (status !== "pending" && status !== "refund") ||
              destinationTx !== undefined ||
              row.gas !== undefined)
    )
        throw Error("storage");
    return Object.freeze({ receipt, status, started, destinationTx, gas });
}

export function relayRecord(owner: string): RelayRecord | undefined {
    try {
        const raw = localStorage.getItem(key(owner));
        return raw === null ? undefined : decode(owner, raw);
    } catch {
        throw Error("storage");
    }
}
function store(record: RelayRecord) {
    try {
        const owner = record.receipt.owner;
        const data = JSON.stringify(record, (_, v) =>
            typeof v === "bigint" ? v.toString() : v
        );
        // An invalid result must never overwrite the pending recovery data.
        const checked = decode(owner, data);
        localStorage.setItem(key(owner), data);
        if (localStorage.getItem(key(owner)) !== data) throw Error("storage");
        return checked;
    } catch {
        throw Error("storage");
    }
}

export function recordDeposit(quote: RelayQuote, payment: Payment) {
    const {
        owner,
        recipient,
        destination,
        output,
        units,
        fee,
        orderId,
        requestId,
    } = quote;
    const previous = relayRecord(owner);
    if (
        previous &&
        (previous.status === "pending" ||
            sameHash(previous.receipt.orderId, orderId) ||
            sameHash(previous.receipt.requestId, requestId) ||
            sameHash(previous.receipt.transaction, payment.transaction))
    )
        throw Error("pending");
    if (
        !same(payment.address, owner) ||
        !hash(payment.transaction) ||
        typeof units !== "bigint" ||
        typeof fee !== "bigint" ||
        typeof output !== "bigint"
    )
        throw Error("scope");
    return store({
        status: "pending",
        started: Date.now(),
        receipt: {
            owner,
            recipient,
            destination,
            output,
            units,
            fee,
            orderId,
            requestId,
            transaction: payment.transaction,
        },
    });
}
export function finishDeposit(
    record: RelayRecord,
    result:
        | { status: "delivered"; destinationTx: string; fee: bigint }
        | { status: "refund" }
) {
    const live = relayRecord(record.receipt.owner);
    if (
        live?.status !== "pending" ||
        record.status !== "pending" ||
        live.started !== record.started ||
        Object.entries(live.receipt).some(
            ([field, value]) => record.receipt[field] !== value
        )
    )
        throw Error("pending");
    if (result.status === "refund") return store({ ...live, status: "refund" });
    if (result.status !== "delivered" || typeof result.fee !== "bigint")
        throw Error("storage");
    return store({
        ...live,
        status: "delivered",
        destinationTx: result.destinationTx,
        gas: result.fee,
    });
}
