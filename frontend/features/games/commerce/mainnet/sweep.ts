import type { CashoutQuote, PersonalWallet } from "./cashout";
import { address, same, OUSD, type Payment } from "./terms.ts";

// A separate, non-renewing transfer budget. Never shared with a game.
export const SWEEP_CAP = 10_000_000n;
export const MIN_EXCESS = 100_000n;
export const MAX_FEE = 5_000n;

export type SweepPlan = Readonly<{
    owner: string;
    to: string;
    keep: bigint;
    expires: number;
    remaining: bigint;
}>;

export interface SweepProvider {
    start(
        wallet: PersonalWallet,
        keep: bigint,
        signal: AbortSignal
    ): Promise<SweepPlan>;
    send(quote: CashoutQuote, signal: AbortSignal): Promise<Payment>;
    revoke(signal: AbortSignal): Promise<void>;
    forget(): void;
}

// Do not sweep the last fraction of a cent or depend on future network fees.
export function excess(plan: SweepPlan, balance: bigint, now: number) {
    if (
        !address(plan.owner) ||
        !address(plan.to) ||
        same(plan.owner, plan.to) ||
        same(plan.to, OUSD) ||
        plan.keep <= 0n ||
        plan.expires <= now + 5 ||
        plan.remaining > SWEEP_CAP
    )
        return 0n;
    const available = balance - plan.keep;
    const units =
        (available < plan.remaining ? available : plan.remaining) - MAX_FEE;
    return units >= MIN_EXCESS ? units : 0n;
}
