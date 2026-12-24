import { deployments } from "../../birdwatch/contracts";
import { accountTag } from "./browserState";
import origins from "./origins.json";
import {
    address,
    CHAIN,
    isValidCap,
    MAX_DRINK_FEE,
    ORIGIN,
    OUSD,
    PRICE,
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
            ORIGIN !== origins.preview ||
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
            raw: string | null
        ): Checkpoint {
            // The browser lock spans signing and receipt verification. The
            // server consumes the old revision BEFORE signing. Losing the tab
            // releases the lock, never the old authority or prepaid ETH.
            let held: string | undefined;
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
                            const previous =
                                raw === null ? null : await digest(raw);
                            const pending = nonce();
                            if (
                                !(await exchange(device, previous, pending)) ||
                                change !== revision ||
                                !current()
                            )
                                throw Error("stale");
                            held = pending;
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
            async function replace(next: Balance | "hold" | "remove") {
                if (!current()) throw Error("stale");
                const change = ++revision;
                if (next === "hold") return claim(change);
                const prior = raw;
                if (!prior && !held) return;
                // Disable locally *before* awaiting a pause/removal. Closing
                // the page or losing connectivity must never undo a pause.
                if (prior && (next === "remove" || next.paused)) {
                    localStorage.removeItem(key);
                    raw = null;
                }
                const write = navigator.locks.request(key, async () => {
                    // A newer Pause or Remove wins even while Resume is
                    // awaiting the server with the very same local pointer.
                    if (change !== revision || !current()) throw Error("stale");
                    const previous = held ?? (await digest(prior));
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
                    const value = saved ? await digest(saved) : null;
                    if (
                        !(await exchange(device, previous, value)) ||
                        change !== revision ||
                        !current()
                    )
                        throw Error("stale");
                    if (saved) localStorage.setItem(key, saved);
                    raw = saved;
                    held = undefined;
                });
                // Queue the write under the same lock before letting go.
                release?.();
                release = undefined;
                return write;
            }
            return { current, replace, detach };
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
                return checkpoint(owner, cap, nonce(), null);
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
                            raw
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
    detach?(): void;
};
