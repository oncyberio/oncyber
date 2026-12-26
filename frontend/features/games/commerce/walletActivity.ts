import type { Storefront } from "../../../../games/runtime/src/storefront";

// Display only. Never recover a payer, a balance or an allowance from receipts.
export type Receipt = {
    hash: string;
    time: number;
    cents: number;
    product?: string; // Omitted for a limit change. No payment in that case.
    image?: string;
};
export const activityChanged = "oc.tempo.receipts";
export const historySize = 30;

export function activityKey(
    account: string,
    address: string,
    shop: Storefront
) {
    return JSON.stringify([
        "luna-luna-1987",
        "tempo-moderato",
        "AlphaUSD",
        account,
        address.toLowerCase(),
        shop.recipient.toLowerCase(),
    ]);
}

export function validReceipt(row: Receipt) {
    return (
        row &&
        typeof row.hash === "string" &&
        /^0x[0-9a-f]{64}$/i.test(row.hash) &&
        Number.isSafeInteger(row.time) &&
        row.time > 0 &&
        row.time < 8640000000000000 &&
        Number.isSafeInteger(row.cents) &&
        row.cents >= 0 &&
        (row.product === undefined || typeof row.product === "string") &&
        (row.image === undefined ||
            (typeof row.image === "string" &&
                row.image.length < 48000 &&
                /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(row.image)))
    );
}

export function recent(rows: Receipt[], entry?: Receipt) {
    const seen = new Set<string>();
    return (entry ? [entry, ...rows] : rows)
        .filter((row) => {
            if (!validReceipt(row)) return false;
            const key = row.hash.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .sort((a, b) => b.time - a.time)
        .slice(0, historySize);
}

// Independent of the encrypted allowance vault. Serialize read/modify/write
// across tabs, keep images small and bounded, and close every connection.
export function activity(key: string, entry?: Receipt) {
    return new Promise<Receipt[]>((resolve, reject) => {
        const open = indexedDB.open("oncyber-world-receipts", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("history");
        open.onerror = open.onblocked = () =>
            reject(new Error("Storage unavailable"));
        open.onsuccess = () => {
            const db = open.result;
            try {
                const tx = db.transaction(
                    "history",
                    entry ? "readwrite" : "readonly"
                );
                const store = tx.objectStore("history");
                const request = store.get(key);
                let rows: Receipt[];
                request.onsuccess = () => {
                    rows = recent(
                        Array.isArray(request.result) ? request.result : [],
                        entry
                    );
                    if (entry) store.put(rows, key);
                };
                tx.oncomplete = () => resolve(rows);
                tx.onabort = () => reject(new Error("Could not read receipts"));
            } catch (err) {
                reject(err);
            } finally {
                db.close();
            }
        };
    });
}

// Persist the confirmed amount immediately. A slow, missing or tainted
// frame must never delay the order, change its outcome or lose its receipt.
export async function saveReceipt(
    key: string,
    entry: Receipt,
    capture?: () => Promise<string | undefined>
) {
    if (!validReceipt(entry)) return;
    try {
        const image =
            capture && entry.product
                ? Promise.resolve()
                      .then(capture)
                      .catch(() => undefined)
                : undefined;
        await activity(key, entry);
        window.dispatchEvent(new Event(activityChanged));
        const jpeg = await image;
        if (jpeg && validReceipt({ ...entry, image: jpeg })) {
            await activity(key, { ...entry, image: jpeg });
            window.dispatchEvent(new Event(activityChanged));
        }
    } catch {
        // Receipt history is optional, including in private browsing.
    }
}
