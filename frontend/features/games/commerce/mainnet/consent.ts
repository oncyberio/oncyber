import {
    address,
    CAP,
    isValidCap,
    MAX_CAP,
    PRICE,
    RECIPIENT,
    REMEMBER_FOR,
    same,
    type Grant,
} from "./terms";

// Both fields are stored as decimal OUSD base units. A remainder can
// include fractions of a cent after the network fee.
const maxDigits = MAX_CAP.toString().length;
function storedUnits(value: unknown): bigint {
    if (
        typeof value !== "string" ||
        value.length > maxDigits ||
        !/^[1-9]\d*$/.test(value)
    )
        throw Error("scope");
    return BigInt(value);
}

// A hint to look up a previously verified permission. Only the SDK can
// restore its matching browser key and validate the live on-chain limit.
export async function consentStore(account?: string) {
    if (
        !account ||
        account.length > 256 ||
        account.trim() !== account ||
        /^(guest(-.*)?|anonymous|null|undefined)$/i.test(account)
    )
        return;
    try {
        if (!window.isSecureContext || !window.indexedDB || !crypto.randomUUID)
            return;
        const bytes = new TextEncoder().encode(
            address(account) ? account.toLowerCase() : account
        );
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const key =
            "oncyber:tempo:luna:1:" +
            Array.from(new Uint8Array(digest), (b) =>
                b.toString(16).padStart(2, "0")
            ).join("");
        const pauseKey = key + ":paused";
        const test = key + ":probe";
        localStorage.setItem(test, "1");
        localStorage.removeItem(test);
        function read(): Grant | undefined {
            const raw = localStorage.getItem(key);
            if (!raw) return;
            if (raw.length > 512) throw Error("scope");
            const {
                id,
                address: owner,
                expires,
                remaining: encodedRemaining,
                cap: encodedCap = CAP.toString(),
            } = JSON.parse(raw);
            const now = Math.floor(Date.now() / 1000);
            if (Number.isSafeInteger(expires) && expires <= now) {
                localStorage.removeItem(key);
                if (same(localStorage.getItem(pauseKey), id))
                    localStorage.removeItem(pauseKey);
                return;
            }
            const cap = storedUnits(encodedCap);
            const remaining = storedUnits(encodedRemaining);
            if (
                isValidCap(cap) &&
                address(id) &&
                address(owner) &&
                !same(owner, RECIPIENT) &&
                Number.isSafeInteger(expires) &&
                expires > now + 3 &&
                expires <= now + REMEMBER_FOR &&
                remaining > PRICE &&
                remaining <= cap - PRICE
            )
                return {
                    id,
                    address: owner,
                    cap,
                    expires,
                    remaining,
                    remembered: true,
                };
            throw Error("scope");
        }
        function matches(grant: Grant, prior = read()) {
            return (
                !!prior &&
                same(grant.id, prior.id) &&
                same(grant.address, prior.address) &&
                (grant.cap === undefined ? CAP : grant.cap) === prior.cap &&
                grant.expires === prior.expires &&
                grant.remaining === prior.remaining
            );
        }
        return {
            read,
            matches,
            changed: (event: StorageEvent) =>
                !event.key || event.key === key || event.key === pauseKey,
            paused: (grant: Grant) => {
                const paused = localStorage.getItem(pauseKey);
                if (paused !== null && !address(paused)) throw Error("scope");
                return same(paused, grant.id);
            },
            pause(grant: Grant, paused: boolean) {
                if (!matches(grant)) throw Error("expired");
                if (paused) localStorage.setItem(pauseKey, grant.id);
                else localStorage.removeItem(pauseKey);
            },
            commit(previous: Grant, left: bigint) {
                const { cap = CAP } = previous;
                if (
                    !isValidCap(cap) ||
                    typeof left !== "bigint" ||
                    left <= PRICE ||
                    left > cap - PRICE ||
                    left > previous.remaining
                )
                    throw Error("scope");
                if (previous.remaining === cap ? !!read() : !matches(previous))
                    throw Error("busy");
                const { id, address, expires } = previous;
                localStorage.setItem(
                    key,
                    JSON.stringify({
                        id,
                        address,
                        expires,
                        cap: cap.toString(),
                        remaining: left.toString(),
                    })
                );
            },
            clear(grant: Grant) {
                if (matches(grant)) localStorage.removeItem(key);
                if (same(localStorage.getItem(pauseKey), grant.id))
                    localStorage.removeItem(pauseKey);
            },
        };
    } catch {
        // Browsers without persistent storage can still use a visit-only key.
    }
}
