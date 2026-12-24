// A visit has one balance in microdollars. It is local to one verified
// wallet and cannot sign anything. Each product validates its own terms.
export function visitFunds(
    owner: string,
    cap: bigint,
    expires: number,
    changed?: (remaining: bigint) => void
) {
    let remaining = cap;
    let held = false;
    let revoked = false;
    const active = (at: number) =>
        !revoked && Number.isSafeInteger(at) && at < expires;
    return {
        owner,
        cap,
        expires,
        active,
        remaining: () => remaining,
        pending: () => held,
        revoke() {
            revoked = true;
        },
        reserve(units: bigint, at: number) {
            if (
                !active(at) ||
                held ||
                typeof units !== "bigint" ||
                units < 0n ||
                units > remaining
            )
                return;
            held = true;
            remaining -= units;
            changed?.(remaining);
            let settled = false;
            return (actual: bigint) => {
                if (
                    revoked ||
                    settled ||
                    typeof actual !== "bigint" ||
                    actual < 0n
                )
                    return false;
                settled = true;
                remaining += units - actual;
                if (remaining < 0n) remaining = 0n;
                held = false;
                changed?.(remaining);
                return true;
            };
        },
    };
}

export type VisitFunds = ReturnType<typeof visitFunds>;
export type ParkFunds = {
    current(): VisitFunds | undefined;
    start(cap: bigint): VisitFunds;
    remove(limit: VisitFunds): void;
};
