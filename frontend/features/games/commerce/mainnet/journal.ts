import { positiveUnits, type CashoutQuote } from "./cashout";
import { address, hash, OUSD, same, type Payment } from "./terms";

export type TransferRecord = {
    quote: CashoutQuote;
    payment?: Payment;
    auto: boolean;
    status: "sending" | "pending" | "verified";
    started: number;
};

function key(owner: string) {
    if (!address(owner)) throw Error("storage");
    return "oncyber:tempo:transfer:v1:" + owner.toLowerCase();
}

const timestamp = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
const decimal = (s: unknown) =>
    typeof s === "string" && /^(0|[1-9][0-9]{0,77})$/.test(s);

// Receipt lookup and duplicate prevention only. An expired quote may still
// have an outstanding transaction. Never replay a saved quote to send money.
function decode(owner: string, raw: string): TransferRecord {
    if (raw.length > 1024) throw Error("storage");
    const row = JSON.parse(raw);
    const { from, to, units, memo, expires, fee, tx, auto, status, started } =
        row;
    if (
        Object.keys(row).length !== 10 ||
        !same(owner, from) ||
        !address(to) ||
        same(from, to) ||
        same(OUSD, to) ||
        !hash(memo) ||
        !timestamp(expires) ||
        !timestamp(started) ||
        !decimal(units) ||
        !positiveUnits(BigInt(units)) ||
        !decimal(fee) ||
        !positiveUnits(BigInt(units) + BigInt(fee)) ||
        typeof auto !== "boolean" ||
        !(status === "sending"
            ? tx === null
            : (status === "pending" || status === "verified") && hash(tx))
    )
        throw Error("storage");
    return {
        quote: {
            owner: from,
            to,
            units: BigInt(units),
            memo,
            expires,
            fee: BigInt(fee),
        },
        payment: tx ? { address: from, transaction: tx } : undefined,
        auto,
        status,
        started,
    };
}

function load(owner: string): TransferRecord | undefined {
    try {
        const raw = localStorage.getItem(key(owner));
        if (raw !== null) return decode(owner, raw);
    } catch {
        throw Error("storage");
    }
}

export function readTransfer(owner: string, strict = false) {
    if (strict) return load(owner);
    try {
        return load(owner);
    } catch {
        // The UI can still render. A write must independently pass load().
        return undefined;
    }
}

function save({ quote, payment, status, auto, started }: TransferRecord) {
    try {
        const { owner, to, units, memo, expires, fee } = quote;
        if (payment && !same(owner, payment.address)) throw Error("storage");
        // Project only public receipt fields, even when a provider adds data.
        const raw = JSON.stringify({
            from: owner,
            to,
            units: units.toString(),
            memo,
            expires,
            fee: fee.toString(),
            tx: payment?.transaction ?? null,
            auto,
            status,
            started,
        });
        decode(owner, raw);
        const name = key(owner);
        localStorage.setItem(name, raw);
        if (localStorage.getItem(name) !== raw) throw Error("storage");
    } catch {
        throw Error("storage");
    }
}

export function beginTransfer(quote: CashoutQuote, auto: boolean) {
    const previous = load(quote.owner);
    if (
        previous &&
        (previous.status !== "verified" || previous.quote.memo === quote.memo)
    )
        throw Error("pending");
    if (auto && !navigator.locks?.request) throw Error("storage");
    save({ quote, auto, status: "sending", started: Date.now() });
}

function matching(quote: CashoutQuote) {
    const record = load(quote.owner);
    const q = record?.quote;
    if (
        q &&
        q.memo === quote.memo &&
        same(q.to, quote.to) &&
        q.units === quote.units &&
        q.fee === quote.fee &&
        q.expires === quote.expires
    )
        return record;
}

export function submitted(quote: CashoutQuote, payment: Payment) {
    const record = matching(quote);
    if (record?.status === "sending")
        save({ ...record, payment, status: "pending" });
}

export function settled(quote: CashoutQuote) {
    const record = matching(quote);
    if (record?.status === "pending") save({ ...record, status: "verified" });
}

export function clearTransfer(quote: CashoutQuote) {
    if (!matching(quote)) return;
    try {
        localStorage.removeItem(key(quote.owner));
    } catch {
        throw Error("storage");
    }
}

export async function withTransferLock<T>(
    owner: string,
    work: () => Promise<T>
): Promise<T> {
    const name = key(owner);
    if (!navigator.locks?.request) return work();
    return navigator.locks.request(
        name,
        { mode: "exclusive", ifAvailable: true },
        (lock) => {
            if (!lock) throw Error("busy");
            return work();
        }
    );
}
