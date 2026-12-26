import { visitFunds } from "./visitFunds";

// One in-memory spending decision. The host supplies canonical identifiers
// and amounts in the asset's smallest unit. No wallet, network or storage.
type Purchase = {
    chain: string | number;
    asset: string;
    payer: string;
    merchant: string;
    product: string;
    units: bigint;
};

export function visitAllowance(
    terms: Purchase,
    cap: bigint,
    maxFee: bigint,
    expires: number,
    funds = visitFunds(terms.payer, cap, expires)
) {
    const approved = { ...terms };
    if (
        approved.units <= 0n ||
        maxFee < 0n ||
        cap < approved.units + maxFee ||
        !Number.isSafeInteger(expires) ||
        funds.owner !== terms.payer ||
        funds.cap !== cap ||
        funds.expires !== expires
    )
        throw Error("limit");

    const reserve = approved.units + maxFee;
    const matches = (request: Purchase, now: number) =>
        funds.active(now) &&
        request.chain === approved.chain &&
        request.asset === approved.asset &&
        request.payer === approved.payer &&
        request.merchant === approved.merchant &&
        request.product === approved.product &&
        request.units === approved.units;

    return {
        reserve(request: Purchase, now: number) {
            if (!matches(request, now)) return;
            const settle = funds.reserve(reserve, now);
            if (!settle) return;
            let settled = false;
            return {
                allows: (current: Purchase, time: number) =>
                    !settled && matches(current, time),
                // Only a verified receipt can release unused fee headroom.
                // Without one, the most it can cost counts as spent.
                settle(fee = maxFee) {
                    if (settled) return;
                    settled = true;
                    if (typeof fee !== "bigint" || fee < 0n || fee > maxFee)
                        return;
                    if (settle(approved.units + fee)) return funds.remaining();
                },
                /** Only for a payment that never left the wallet. */
                cancel() {
                    if (settled) return false;
                    settled = true;
                    return settle.cancel();
                },
            };
        },
    };
}
