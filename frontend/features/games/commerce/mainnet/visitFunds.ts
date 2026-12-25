import type { Checkpoint } from "./lunaAllowance";

// No expiry timer is armed for a non-renewing, explicitly saved Luna limit.
// This sentinel never goes into a provider request or an on-chain permission.
export const UNTIL_REMOVED = Number.MAX_SAFE_INTEGER;

type Persistence = {
    checkpoint: Checkpoint;
    remaining: bigint;
    credit: bigint;
    paused: boolean;
    failed(): void;
};

// One verified payer shares a balance in microdollars and any already
// accounted-for ETH. Each product still validates its own terms.
export function visitFunds(
    owner: string,
    cap: bigint,
    expires: number,
    changed?: (remaining: bigint) => void,
    saved?: Persistence
) {
    let remaining = saved?.remaining ?? cap;
    let credit = saved?.credit ?? 0n;
    let paused = !!saved?.paused;
    let held = false;
    let revoked = false;
    let claimed = false;
    let claiming = false;
    let saving: Promise<void> | undefined;
    let writing = false;
    const checkpoint = saved?.checkpoint;
    const active = (at: number) =>
        !revoked &&
        Number.isSafeInteger(at) &&
        at < expires &&
        (!checkpoint || checkpoint.current());
    const publish = () => {
        if (!checkpoint) return;
        writing = true;
        const save = checkpoint
            .replace({ remaining, credit, paused })
            .catch(() => {
                // A newer save or a removal carries on from this one, and
                // answers for both.
                if (revoked || save !== saving) return;
                revoked = true;
                checkpoint.detach?.();
                saved.failed();
            })
            .finally(() => {
                if (save === saving) writing = false;
            });
        saving = save;
    };
    return {
        owner,
        cap,
        expires,
        active,
        persistent: !!checkpoint,
        remaining: () => remaining,
        credit: () => credit,
        pending: () => held,
        pause(value: boolean) {
            if (held) throw Error("busy");
            paused = value;
            publish();
        },
        revoke(preserve = false) {
            revoked = true;
            if (!checkpoint) return;
            if (preserve) {
                if (!writing) checkpoint.detach?.();
            } else {
                void checkpoint
                    .replace("remove")
                    .catch(() => {})
                    .finally(() => checkpoint.detach?.());
            }
        },
        /** Wakes the server a purchase asks first. Changes nothing. */
        async prepare() {
            if (!held && !revoked && !writing) await checkpoint?.prepare?.();
        },
        async beforeSign() {
            if (!checkpoint) return;
            if (revoked || !held || claimed) throw Error("limit");
            claimed = claiming = true;
            try {
                await saving;
                if (revoked) throw Error("limit");
                await checkpoint.replace("hold").catch((error) => {
                    // This tab never acquired the reservation. Its error
                    // cleanup must not erase the revision another tab is
                    // claiming.
                    revoked = true;
                    checkpoint.detach?.();
                    throw error;
                });
            } finally {
                claiming = false;
            }
            if (revoked) throw Error("limit");
        },
        async flush() {
            await saving;
        },
        reserve(units: bigint, at: number, useCreditWei = 0n) {
            if (
                !active(at) ||
                held ||
                typeof units !== "bigint" ||
                units < 0n ||
                units > remaining ||
                typeof useCreditWei !== "bigint" ||
                useCreditWei < 0n
            )
                return;
            const before = credit;
            held = true;
            remaining -= units;
            credit = credit > useCreditWei ? credit - useCreditWei : 0n;
            changed?.(remaining);
            let settled = false;
            function settle(actual: bigint, addCreditWei = 0n) {
                if (
                    revoked ||
                    settled ||
                    (checkpoint && !claimed) ||
                    typeof actual !== "bigint" ||
                    actual < 0n ||
                    typeof addCreditWei !== "bigint" ||
                    addCreditWei < 0n
                )
                    return false;
                settled = true;
                remaining += units - actual;
                if (remaining < 0n) remaining = 0n;
                credit += addCreditWei;
                held = false;
                claimed = false;
                publish();
                changed?.(remaining);
                return true;
            }
            // Only for a payment that never left the wallet. Puts back what
            // was held, so a bird that flew off costs nobody their limit.
            // While a hold is still on its way to the server nobody can say
            // what is saved there, so that one can't be taken back.
            settle.cancel = () => {
                if (revoked || settled || claiming) return false;
                settled = true;
                remaining += units;
                credit = before;
                held = false;
                if (claimed) publish();
                claimed = false;
                changed?.(remaining);
                return true;
            };
            return settle;
        },
    };
}

export type VisitFunds = ReturnType<typeof visitFunds>;
export type ParkFunds = {
    current(): VisitFunds | undefined;
    start(cap: bigint): VisitFunds;
    remove(limit: VisitFunds): void;
};
