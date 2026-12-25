import { deployments } from "../../birdwatch/contracts";
import { accountTag } from "./browserState";
import {
    address,
    CHAIN,
    isValidCap,
    MAX_DRINK_FEE,
    ORIGIN,
    OUSD,
    PRICE,
    previewSigner,
    RECIPIENT,
    same,
} from "./terms";

type Balance = { remaining: bigint; credit: bigint; paused: boolean };
type Snapshot = Balance & { owner: string; cap: bigint };

// Only the trusted game host can create a checkpoint after explicit approval.
// Browser data is never authority. The API must recognize the exact snapshot
// for this login and consume it atomically before another signature.
const policy = [
    "luna-luna-1987",
    "birds-v1",
    deployments,
    CHAIN,
    OUSD,
    RECIPIENT,
    PRICE.toString(),
    MAX_DRINK_FEE.toString(),
];
const hex = (bytes: Uint8Array) =>
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const nonce = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const id = (s: unknown): s is string =>
    typeof s === "string" && /^[a-f0-9]{64}$/.test(s);

function decode(raw: string): Snapshot & { device: string } {
    if (!raw || raw.length > 512) throw Error("scope");
    const { device, version, owner, cap, remaining, credit, paused } =
        JSON.parse(raw);
    const units = (s: unknown) =>
        typeof s === "string" && /^(0|[1-9][0-9]{0,23})$/.test(s);
    if (
        !id(device) ||
        !id(version) ||
        !address(owner) ||
        same(owner, RECIPIENT) ||
        !units(cap) ||
        !isValidCap(BigInt(cap)) ||
        !units(remaining) ||
        BigInt(remaining) > BigInt(cap) ||
        !units(credit) ||
        typeof paused !== "boolean"
    )
        throw Error("scope");
    return {
        device,
        owner,
        cap: BigInt(cap),
        remaining: BigInt(remaining),
        credit: BigInt(credit),
        paused,
    };
}

export function lunaStorage(account: string) {
    try {
        if (
            !previewSigner() ||
            location.origin !== ORIGIN ||
            !window.isSecureContext ||
            !crypto.subtle ||
            !navigator.locks?.request
        )
            return;
        const key = "oncyber:luna:allowance:v1:" + accountTag(account);
        const read = () => localStorage.getItem(key);
        read();
        const digest = async (raw: string) =>
            hex(
                new Uint8Array(
                    await crypto.subtle.digest(
                        "SHA-256",
                        new TextEncoder().encode(
                            JSON.stringify([policy, account, raw])
                        )
                    )
                )
            );
        async function exchange(
            device: string,
            previous: string | null,
            next: string | null
        ) {
            const response = await fetch("/api/commerce/luna-allowance", {
                method: "POST",
                mode: "same-origin",
                credentials: "same-origin",
                cache: "no-store",
                redirect: "error",
                keepalive: true,
                signal: AbortSignal.timeout(6000),
                headers: {
                    "Content-Type": "application/json",
                    "X-OC-Luna-Allowance": "1",
                },
                body: JSON.stringify({ account, device, previous, next }),
            });
            if (response.status === 409) return false;
            if (response.status !== 204) throw Error("storage");
            return true;
        }

        function checkpoint(
            owner: string,
            cap: bigint,
            device: string,
            raw: string | null,
            /** What the server is known to hold for it. */
            known: string | null
        ): Checkpoint {
            // The browser lock spans signing and receipt verification. The
            // server consumes the old revision BEFORE signing. Losing the tab
            // releases the lock, never the old authority or prepaid ETH.
            let held = false;
            // What it may hold instead, because a reply never came. Only this
            // tab can have put that there, and nothing was signed for it.
            let maybe: string[] = [];
            let release: (() => void) | undefined;
            let detached = false;
            let revision = 0;
            const current = () => {
                try {
                    return !detached && read() === raw;
                } catch {
                    return false;
                }
            };
            function detach() {
                detached = true;
                release?.();
            }
            function claim(change: number) {
                return new Promise<void>((resolve, reject) => {
                    navigator.locks
                        .request(key, { ifAvailable: true }, async (lock) => {
                            if (
                                !lock ||
                                change !== revision ||
                                !current() ||
                                held
                            )
                                throw Error("busy");
                            if (
                                !(await move(nonce(), true)) ||
                                change !== revision ||
                                !current()
                            )
                                throw Error("stale");
                            held = true;
                            if (raw) localStorage.removeItem(key);
                            raw = null;
                            await new Promise<void>((done) => {
                                release = done;
                                resolve();
                            });
                        })
                        .catch(reject);
                });
            }
            function put(copy: string | null) {
                if (copy) localStorage.setItem(key, copy);
                else localStorage.removeItem(key);
                raw = copy;
            }
            // A lost reply leaves two possibilities, and the server knows
            // which. Saving the same balance twice changes nothing. A hold
            // never waits for a slow server twice, because the press that
            // pays is only good for a few seconds.
            async function settle(
                previous: string | null,
                value: string | null,
                hold = false
            ) {
                try {
                    return await exchange(device, previous, value);
                } catch (error) {
                    if (!value || (hold && error?.name === "TimeoutError"))
                        throw error;
                    return (
                        (await exchange(device, value, value)) ||
                        exchange(device, previous, value)
                    );
                }
            }
            async function move(value: string | null, hold = false) {
                const states = [known, ...maybe];
                if (value) maybe.push(value);
                for (const state of states)
                    if (await settle(state, value, hold)) {
                        known = value;
                        maybe = [];
                        return true;
                    }
                return false;
            }
            async function replace(next: Balance | "hold" | "remove") {
                if (!current()) throw Error("stale");
                const change = ++revision;
                if (next === "hold") return claim(change);
                const prior = raw;
                if (!prior && !held && !maybe.length) return;
                const saved =
                    next === "remove"
                        ? null
                        : JSON.stringify({
                              device,
                              version: nonce(),
                              owner,
                              cap: cap.toString(),
                              remaining: next.remaining.toString(),
                              credit: next.credit.toString(),
                              paused: next.paused,
                          });
                if (saved) decode(saved);
                // Put a pause, a removal or what a purchase left over down
                // *before* awaiting anything. Closing the page or losing
                // connectivity must never undo a pause, nor cost a visitor
                // their limit. A copy the server hasn't agreed to is worth
                // nothing, so only Resume has to wait for it.
                if (!prior || next === "remove" || next.paused) put(saved);
                const write = navigator.locks.request(key, async () => {
                    // A newer Pause or Remove wins even while Resume is
                    // awaiting the server with the very same local pointer.
                    const newest = () => change === revision && current();
                    if (!newest()) throw Error("stale");
                    if (!(await move(saved && (await digest(saved))))) {
                        if (raw === saved && current()) put(null);
                        throw Error("stale");
                    }
                    held = false;
                    if (!newest()) throw Error("stale");
                    if (raw !== saved) put(saved);
                });
                // Queue the write under the same lock before letting go.
                release?.();
                release = undefined;
                return write;
            }
            // Asks about the saved limit without touching it. No lock, so a
            // purchase that starts meanwhile never waits for this.
            async function prepare() {
                if (raw && current()) await exchange(device, known, known);
            }
            return { current, replace, prepare, detach };
        }
        return {
            exists() {
                try {
                    return read() !== null;
                } catch {
                    return false;
                }
            },
            changed: (e: StorageEvent) => !e.key || e.key === key,
            fresh(owner: string, cap: bigint) {
                if (read() !== null) throw Error("stale");
                return checkpoint(owner, cap, nonce(), null, null);
            },
            async restore() {
                if (!read()) return;
                return navigator.locks.request(key, async () => {
                    const raw = read();
                    if (!raw) return;
                    let saved: ReturnType<typeof decode>;
                    try {
                        saved = decode(raw);
                    } catch {
                        localStorage.removeItem(key);
                        return;
                    }
                    const tag = await digest(raw);
                    const ok = await exchange(saved.device, tag, tag);
                    if (read() !== raw) return;
                    if (!ok) {
                        localStorage.removeItem(key);
                        return;
                    }
                    return {
                        ...saved,
                        checkpoint: checkpoint(
                            saved.owner,
                            saved.cap,
                            saved.device,
                            raw,
                            tag
                        ),
                    };
                });
            },
        };
    } catch {
        return;
    }
}
export type LunaStorage = ReturnType<typeof lunaStorage>;
export type Checkpoint = {
    current(): boolean;
    replace(next: Balance | "hold" | "remove"): Promise<void>;
    prepare?(): Promise<void>;
    detach?(): void;
};
