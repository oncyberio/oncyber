import type { BirdQuote } from "../commerce/mainnet/embedded";
import { address, hash, same, type Payment } from "../commerce/mainnet/terms";
import { observeData, type Sighting } from "./birds";

export type ObservationRecord = Readonly<{
    owner: string;
    sighting: Sighting;
    transaction: string;
    started: number;
    status: "pending" | "confirmed" | "failed";
}>;
type Journal = { last: ObservationRecord; confirmed: number[] };

function key(owner: string) {
    if (!address(owner)) throw Error("storage");
    return "oncyber:ethereum:birds-observation:v1:" + owner.toLowerCase();
}
function token(s: Sighting) {
    observeData(s); // Canonical fee, block, sanctuary and bird ranges.
    return (s.sanctuary - 1) * 100 + s.bird;
}
function label(text: unknown) {
    return (
        typeof text === "string" &&
        text.length > 0 &&
        text.length <= 64 &&
        text === text.trim() &&
        !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(text)
    );
}

// Store only public receipt details and the confirmed token IDs. Another
// sighting can replace the latest receipt without forgetting earlier mints.
function encode(row: ObservationRecord, confirmed: number[]) {
    const { owner, transaction, started, status } = row;
    const { sanctuary, bird, block, name, place, fee } = row.sighting;
    if (typeof fee !== "bigint") throw Error("storage");
    return JSON.stringify({
        owner,
        transaction,
        started,
        status,
        sighting: { sanctuary, bird, block, name, place, fee: fee.toString() },
        confirmed,
    });
}
function decode(owner: string, raw: string): Journal {
    if (typeof raw !== "string" || raw.length > 6144) throw Error("storage");
    const row = JSON.parse(raw);
    const { transaction, started, status, confirmed } = row;
    const { sanctuary, bird, block, name, place, fee } = row.sighting;
    if (
        !same(row.owner, owner) ||
        !hash(transaction) ||
        !transaction.startsWith("0x") ||
        !Number.isSafeInteger(started) ||
        started <= 0 ||
        !["pending", "confirmed", "failed"].includes(status) ||
        !label(name) ||
        !label(place) ||
        typeof fee !== "string" ||
        !/^[1-9]\d{0,16}$/.test(fee) ||
        !Array.isArray(confirmed) ||
        confirmed.some(
            (id, i) =>
                !Number.isInteger(id) ||
                id < 1 ||
                id > 1000 ||
                (i > 0 && id <= confirmed[i - 1])
        )
    )
        throw Error("storage");
    const sighting = Object.freeze({
        sanctuary,
        bird,
        block,
        name,
        place,
        fee: BigInt(fee),
    });
    const last = Object.freeze({
        owner: row.owner,
        transaction,
        started,
        status,
        sighting,
    });
    if (
        confirmed.includes(token(sighting)) !== (status === "confirmed") ||
        encode(last, confirmed) !== raw
    )
        throw Error("storage");
    return { last, confirmed };
}
function load(owner: string): Journal | undefined {
    try {
        const raw = localStorage.getItem(key(owner));
        if (raw !== null) return decode(owner, raw);
    } catch {
        throw Error("storage");
    }
}
function store(
    record: ObservationRecord,
    confirmed: number[]
): ObservationRecord {
    try {
        const name = key(record.owner);
        const raw = encode(record, confirmed);
        // Invalid results must never replace the only pending receipt.
        const { last } = decode(record.owner, raw);
        localStorage.setItem(name, raw);
        if (localStorage.getItem(name) !== raw) throw Error("storage");
        return last;
    } catch {
        throw Error("storage");
    }
}

export function lastObservation(owner: string): ObservationRecord | undefined {
    return load(owner)?.last;
}
export function hasObservation(owner: string, sighting: Sighting): boolean {
    return load(owner)?.confirmed.includes(token(sighting)) ?? false;
}

// Called under the wallet lock with the locally computed transaction hash,
// before the first broadcast. Unknown outcomes have no time-based retry.
export function recordObservation(q: BirdQuote, p: Payment): ObservationRecord {
    const { owner, sighting } = q;
    if (
        !same(owner, p.address) ||
        !hash(p.transaction) ||
        !p.transaction.startsWith("0x")
    )
        throw Error("scope");
    const journal = load(owner);
    const previous = journal?.last;
    const confirmed = journal?.confirmed ?? [];
    if (
        previous?.status === "pending" ||
        previous?.transaction.toLowerCase() === p.transaction.toLowerCase() ||
        confirmed.includes(token(sighting))
    )
        throw Error("pending");
    return store(
        {
            owner,
            sighting,
            transaction: p.transaction,
            started: Date.now(),
            status: "pending",
        },
        confirmed
    );
}

export function finishObservation(
    record: ObservationRecord,
    state: "confirmed" | "failed"
): ObservationRecord {
    const journal = load(record.owner);
    const live = journal?.last;
    if (
        live?.status !== "pending" ||
        record.status !== "pending" ||
        live.owner !== record.owner ||
        live.transaction !== record.transaction ||
        live.started !== record.started ||
        Object.keys(record).length !== Object.keys(live).length ||
        Object.keys(record.sighting ?? {}).length !==
            Object.keys(live.sighting).length ||
        Object.entries(live.sighting).some(
            ([k, v]) => record.sighting[k as keyof Sighting] !== v
        )
    )
        throw Error("pending");
    if (state !== "confirmed" && state !== "failed") throw Error("storage");
    const { confirmed } = journal;
    if (state === "confirmed") {
        confirmed.push(token(live.sighting));
        confirmed.sort((a, b) => a - b);
    }
    return store({ ...live, status: state }, confirmed);
}
