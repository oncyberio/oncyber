import { positiveUnits } from "./cashout";
import type { TransferRecord } from "./journal";
import { MIN_EXCESS, SWEEP_CAP } from "./sweep";
import { address, hash, PHOTO_PRICE, PRICE, same, type Payment } from "./terms";

// A local list of explorer links, never a source of payment authorization,
// fulfillment, balance or transfer recovery. The journal handles recovery.
export type ActivityEntry = {
    category: "lemonade" | "photo" | "cashout" | "sweep";
    units: string;
    transaction: string;
    at: number;
};

const limit = 12;
export const activityChanged = "oncyber:tempo:activity";

async function scope(account: string | undefined, owner: string) {
    if (
        typeof account !== "string" ||
        !account.trim() ||
        account.length > 256 ||
        /^(guest(-.*)?|anonymous|null|undefined)$/i.test(account.trim()) ||
        !address(owner)
    )
        return;
    // Don't write account IDs or wallet addresses into browser storage keys.
    const id = address(account) ? account.toLowerCase() : account;
    const bytes = new TextEncoder().encode(
        JSON.stringify([id, owner.toLowerCase()])
    );
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return (
        activityChanged +
        ":v1:" +
        Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, "0")
        ).join("")
    );
}

function valid(row: ActivityEntry) {
    if (
        !row ||
        Object.keys(row).length !== 4 ||
        !hash(row.transaction) ||
        !Number.isSafeInteger(row.at) ||
        row.at <= 0 ||
        row.at > Date.now() ||
        typeof row.units !== "string" ||
        !/^[1-9]\d{0,77}$/.test(row.units)
    )
        return false;
    const units = BigInt(row.units);
    if (row.category === "lemonade") return units === PRICE;
    if (row.category === "photo") return units === PHOTO_PRICE;
    if (row.category === "sweep")
        return units >= MIN_EXCESS && units <= SWEEP_CAP;
    return row.category === "cashout" && positiveUnits(units);
}

function read(key: string): ActivityEntry[] {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 4096) return [];
    try {
        const rows = JSON.parse(raw);
        if (!Array.isArray(rows) || rows.length > limit) return [];
        const seen = new Set<string>();
        return rows.filter((row) => {
            if (!valid(row)) return false;
            const tx = row.transaction.toLowerCase();
            if (seen.has(tx)) return false;
            seen.add(tx);
            return true;
        });
    } catch {
        return [];
    }
}

export async function readActivity(
    account: string | undefined,
    owner: string
): Promise<ActivityEntry[]> {
    try {
        const key = await scope(account, owner);
        return key ? read(key) : [];
    } catch {
        return [];
    }
}

async function append(
    account: string | undefined,
    payment: Payment,
    category: ActivityEntry["category"],
    units: bigint
) {
    try {
        if (!hash(payment?.transaction) || !positiveUnits(units)) return;
        const transaction = payment.transaction.toLowerCase();
        const entry = {
            category,
            units: units.toString(),
            transaction,
            at: Date.now(),
        };
        if (!valid(entry)) return;
        const key = await scope(account, payment.address);
        if (!key) return;
        const rows = read(key);
        if (rows.some((row) => row.transaction.toLowerCase() === transaction))
            return;
        rows.unshift(entry);
        rows.sort((a, b) => b.at - a.at);
        localStorage.setItem(key, JSON.stringify(rows.slice(0, limit)));
        window.dispatchEvent(new Event(activityChanged));
    } catch {
        // Optional history must never interrupt settlement.
    }
}

// Call only after the host verifies the exact lemonade receipt.
export function recordPurchase(account: string | undefined, payment: Payment) {
    return append(account, payment, "lemonade", PRICE);
}

// The same for a photo, which has a price of its own.
export function recordPhoto(account: string | undefined, payment: Payment) {
    return append(account, payment, "photo", PHOTO_PRICE);
}

export function recordCashout(
    account: string | undefined,
    record: TransferRecord
) {
    if (
        record?.status !== "verified" ||
        !same(record.quote?.owner, record.payment?.address) ||
        typeof record.auto !== "boolean"
    )
        return;
    return append(
        account,
        record.payment,
        record.auto ? "sweep" : "cashout",
        record.quote.units
    );
}
