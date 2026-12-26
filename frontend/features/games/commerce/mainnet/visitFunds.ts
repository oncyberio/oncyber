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
    // Asked for a hold, and nobody answered.
    let unsure = false;
    let claiming: Promise<void> | undefined;
    // A payment that was called off while its hold was on its way.
    let undo: (() => void) | undefined;
    let saving: Promise<void> | undefined;
    let writing = false;
    const checkpoint = saved?.checkpoint;
    const active = (at: number) =>
        !revoked &&
        Number.isSafeInteger(at) &&
        at < expires &&
        (!checkpoint || checkpoint.current());
    // The copy from before is still right when nothing has changed since, so
    // `again` can fail without ending the limit.
    const publish = (again = false) => {
        if (!checkpoint) return;
        writing = true;
        const save = checkpoint
            .replace({ remaining, credit, paused })
            .catch(() => {
                // A newer save or a removal carries on from this one, and
                // answers for both.
                if (revoked || again || save !== saving) return;
                revoked = true;
                checkpoint.detach?.();
                saved.failed();
            })
            .finally(() => {
                if (save === saving) writing = false;
            });
        saving = save;
    };
    async function claim() {
        await saving;
        if (revoked || undo) throw Error("limit");
        claimed = true;
        try {
            await checkpoint.replace("hold");
        } catch (error) {
            // Nobody answered, so nothing gets signed and the limit stays as
            // it was. The next hold or save finds out which it is.
            if (!["busy", "stale"].includes(error?.message)) {
                unsure = true;
                throw Error("unavailable");
            }
            // This tab never acquired the reservation. Its error cleanup must
            // not erase the revision another tab is claiming.
            revoked = true;
            checkpoint.detach?.();
            throw error;
        }
    }
    return {
        owner,
        cap,
        expires,
        active,
        persistent: !!checkpoint,
        remaining: () => remaining,
        credit: () => credit,
        pending: () => held,
        /** Called off, and back as soon as its hold has been answered. */
        returning: () => !!undo,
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
            if (revoked || !held || claiming || claimed) throw Error("limit");
            claiming = claim();
            try {
                await claiming;
            } finally {
                claiming = undefined;
                const calledOff = undo;
                undo = undefined;
                calledOff?.();
            }
            if (revoked || !held) throw Error("limit");
        },
        /** Resolves once nothing about it is on its way any more. */
        async flush() {
            await claiming?.catch(() => {});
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
            function putBack() {
                if (revoked) return saved?.failed();
                remaining += units;
                credit = before;
                held = false;
                if (claimed) publish(unsure);
                claimed = unsure = false;
                changed?.(remaining);
            }
            // Only for a payment that never left the wallet. Puts back what
            // was held, so a bird that flew off costs nobody their limit.
            // One still being set aside goes back once that has an answer,
            // and nothing else is paid from the limit until then.
            settle.cancel = () => {
                if (revoked || settled) return false;
                settled = true;
                if (claiming) undo = putBack;
                else putBack();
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
