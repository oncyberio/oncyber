// Browser-only. A committed row holds one signed, non-exportable key,
// never an OAuth session. A pending row holds no signing material.
import {
    ORIGIN,
    CHAIN,
    OUSD,
    RECIPIENT,
    CAP,
    PRICE,
    address,
    isValidCap,
    same,
} from "../terms.ts";

export function grantSlot(account) {
    const id = typeof account === "string" && account;
    if (
        !id ||
        id.length > 256 ||
        id.trim() !== id ||
        /^(guest(-.*)?|anonymous|null|undefined)$/i.test(id)
    )
        throw Error("account");
    return JSON.stringify([
        ORIGIN,
        address(id) ? id.toLowerCase() : id,
        "luna-luna-1987",
        CHAIN,
        OUSD.toLowerCase(),
        RECIPIENT.toLowerCase(),
        "lemonade",
        PRICE.toString(),
        // Preserve the original single slot for every cap, including
        // pre-slider keys. The selected amount belongs to the revision.
        CAP.toString(),
    ]);
}

// Keep the SDK's structured-cloneable P256 handle. Refuse its server/CLI
// fallback, extractable keys, and key material supplied as plain objects.
export function browserKey(key) {
    const handle = key?.keyPair?.privateKey;
    if (
        typeof CryptoKey === "undefined" ||
        !(handle instanceof CryptoKey) ||
        handle.type !== "private" ||
        handle.extractable !== false ||
        handle.algorithm?.name !== "ECDSA" ||
        handle.algorithm.namedCurve !== "P-256" ||
        handle.usages.length !== 1 ||
        handle.usages[0] !== "sign" ||
        key.privateKey !== undefined ||
        key.keyAuthorization?.keyType !== "p256"
    )
        throw Error("scope");
    const {
        account,
        chainId,
        keyAuthorization,
        keyPair: { publicKey },
    } = key;
    return {
        account,
        chainId,
        keyAuthorization,
        keyPair: { publicKey, privateKey: handle },
    };
}

// IndexedDB serializes read-write transactions across tabs. The decision
// and write must be synchronous inside the same request callback.
export function editGrant(slot, edit) {
    return new Promise((resolve, reject) => {
        let blocked = false;
        const fail = () => {
            blocked = true;
            reject(Error("unavailable"));
        };
        let open;
        try {
            open = indexedDB.open("oncyber.tempo.allowance", 1);
        } catch {
            return fail();
        }
        open.onupgradeneeded = () => open.result.createObjectStore("grants");
        open.onerror = fail;
        open.onblocked = fail;
        open.onsuccess = () => {
            const db = open.result;
            if (blocked) return db.close();
            let result;
            try {
                const tx = db.transaction("grants", "readwrite");
                const rows = tx.objectStore("grants");
                tx.oncomplete = () => resolve(result);
                tx.onabort = fail;
                const read = rows.get(slot);
                read.onsuccess = () => {
                    try {
                        const { value, write } = edit(read.result);
                        result = value;
                        if (write === null) rows.delete(slot);
                        else if (write !== undefined) rows.put(write, slot);
                    } catch (error) {
                        reject(error);
                        tx.abort();
                    }
                };
            } catch {
                fail();
            } finally {
                db.close();
            }
        };
    });
}

const now = () => Math.floor(Date.now() / 1000);
const live = (row) => row?.expires > now() && (row.key || row.until > now());
const rowCap = ({ cap = CAP }) => cap;
const matches = (row, rowId) =>
    row?.id === rowId.id &&
    row.slot === rowId.slot &&
    same(row.owner, rowId.owner) &&
    rowCap(row) === rowCap(rowId) &&
    row.expires === rowId.expires &&
    row.version === rowId.version;

// A tab must consume the exact revision it read before signing. The
// replacement revision becomes usable only after a verified payment.
// A lost response leaves no usable key, even after a reload.
export function grantStore(account, edit = editGrant) {
    const slot = grantSlot(account);
    const update = (fn) => edit(slot, fn);
    return {
        load(id, owner, expectedCap = CAP) {
            return update((row) => {
                if (!live(row)) return { write: null };
                if (!row.key) throw Error("busy");
                if (
                    row.slot !== slot ||
                    row.id !== id ||
                    !same(row.owner, owner)
                )
                    return {};
                if (!isValidCap(expectedCap) || rowCap(row) !== expectedCap)
                    throw Error("scope");
                return { value: row };
            });
        },
        reserve({ id, owner, expires, cap = CAP }, prior) {
            if (!isValidCap(cap) || (prior && rowCap(prior) !== cap))
                throw Error("scope");
            return update((row) => {
                if (
                    prior
                        ? !live(row) ||
                          !matches(row, prior) ||
                          !!row.key !== !!prior.key
                        : live(row)
                )
                    throw Error("busy");
                const reserved = {
                    slot,
                    id,
                    owner,
                    expires,
                    cap,
                    version: crypto.randomUUID(),
                    until: now() + 120,
                };
                return { value: reserved, write: reserved };
            });
        },
        commit(reserved, key, remaining) {
            return update((row) => {
                if (!live(row) || row.key || !matches(row, reserved))
                    throw Error("busy");
                const {
                    slot,
                    id,
                    owner,
                    expires,
                    version,
                    cap = CAP,
                } = reserved;
                if (
                    !isValidCap(cap) ||
                    typeof remaining !== "bigint" ||
                    remaining <= PRICE ||
                    remaining > cap - PRICE
                )
                    throw Error("scope");
                const saved = {
                    slot,
                    id,
                    owner,
                    expires,
                    cap,
                    version,
                    key: browserKey(key),
                    remaining,
                };
                return { value: saved, write: saved };
            });
        },
        remove(record) {
            if (!record) return;
            return update((row) =>
                matches(row, record) ? { write: null } : {}
            );
        },
    };
}
