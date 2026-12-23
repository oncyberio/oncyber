import {
    hasDeliveredEth,
    checkObservation,
    readBirds,
    type Sighting,
} from "./birds";
import { birdBudget, dollars, readRate } from "./budget";
import {
    lastObservation,
    recordObservation,
    finishObservation,
    hasObservation,
    type ObservationRecord,
} from "./observationJournal";
import {
    getPrivyFunding,
    isPrivyFunding,
    type PrivyFunding,
} from "./privySwap";
import {
    recordSwap,
    attachAction,
    swapRecord,
    finishSwap,
    type SwapRecord,
} from "./swapJournal";
import {
    relayRecord,
    finishDeposit,
    type RelayRecord,
} from "../commerce/mainnet/relayJournal";
import { checkRelayReceipt } from "../commerce/mainnet/relaySettlement";
import { readTransfer, withTransferLock } from "../commerce/mainnet/journal";
import { isValidCap, LIFETIME, MAX_CAP, same } from "../commerce/mainnet/terms";
import type { BirdQuote, EmbeddedTempo } from "../commerce/mainnet/embedded";
import { screenTransfer } from "../commerce/mainnet/screen";

const now = () => Math.floor(Date.now() / 1000);
export type Receipt =
    | { step: "observation"; record: ObservationRecord }
    | { step: "legacy"; record: RelayRecord }
    | { step: "funding"; record: SwapRecord };
export type Review = Readonly<{
    bird: BirdQuote;
    funding?: PrivyFunding;
    balance: bigint;
    rate: bigint;
    expires: number;
    debit: bigint;
    total: bigint;
    cap: bigint;
    remaining: bigint;
}>;
export const samePair = (a: Sighting, b: Sighting) =>
    a.bird === b.bird && a.sanctuary === b.sanctuary;
const focused = () => !document.hidden && document.hasFocus();
const gesture = () => focused() && navigator.userActivation?.isActive === true;

export function birdSession(
    wallet: EmbeddedTempo,
    balance: () => Promise<bigint>,
    active: () => boolean,
    account: string
) {
    const owner = wallet.address;
    type Budget = ReturnType<typeof birdBudget>;
    let grant: { budget: Budget; cap: bigint; expires: number };
    let current: Review;
    let pending: {
        hash: string;
        release: (fee?: bigint, delivered?: bigint) => boolean;
    };
    let busy = false;
    let generation = 0;
    function clear() {
        generation++;
        grant = undefined;
        current = undefined;
        pending = undefined;
    }
    function limit() {
        if (grant && grant.expires <= now()) clear();
        return (
            grant && {
                cap: grant.cap,
                remaining: grant.budget.remaining(),
                expires: grant.expires,
            }
        );
    }
    function unresolved(): Receipt | undefined {
        const observation = lastObservation(owner);
        if (observation?.status === "pending")
            return { step: "observation", record: observation };
        const route = relayRecord(owner);
        if (route?.status === "pending")
            return { step: "legacy", record: route };
        const swap = swapRecord(owner);
        if (swap?.status === "pending")
            return { step: "funding", record: swap };
        // Another tab may have reconciled the transaction. Never grant
        // funding credit from a receipt we didn't verify in this tab.
        if (pending && !busy) clear();
    }
    function valid(s: Sighting) {
        if (!active() || !same(owner, wallet.address)) throw Error("account");
        if (hasObservation(owner, s)) throw Error("collected");
        const local = readTransfer(owner, true);
        if (unresolved() || (local && local.status !== "verified") || pending)
            throw Error("pending");
    }
    async function review(s: Sighting, cap: bigint, signal: AbortSignal) {
        const live = limit();
        if (
            busy ||
            !isValidCap(cap) ||
            (live && cap !== live.cap) ||
            !wallet.birdQuote ||
            !wallet.observe
        )
            throw Error("scope");
        valid(s);
        current = undefined;
        const rev = ++generation;
        const [bird, available, rate] = await Promise.all([
            wallet.birdQuote(s, signal),
            balance(),
            readRate(signal),
        ]);
        if (
            rev !== generation ||
            signal.aborted ||
            !same(bird.owner, owner) ||
            !samePair(bird.sighting, s) ||
            bird.sighting.fee !== s.fee ||
            bird.expires <= now()
        )
            throw Error("expired");
        const wei = bird.sighting.fee + bird.gas;
        // Leave a small, disclosed ETH cushion for a gas price change between
        // the fill block and the second review. It stays with the player.
        const need =
            wei > bird.balance ? wei - bird.balance + bird.gas / 10n : 0n;
        const cost = (v: bigint) =>
            grant ? grant.budget.cost(v, rate) : dollars(v, rate);
        const remaining = live?.remaining ?? cap;
        if (cost(wei) > remaining || cost(wei) > MAX_CAP) throw Error("limit");
        let funding: PrivyFunding;
        if (need) {
            if (!wallet.swap || !wallet.swapStatus)
                throw Error("swap-unavailable");
            const spot = dollars(need, rate);
            const maxDebit = remaining - cost(need < wei ? wei - need : 0n);
            if (maxDebit <= 0n) throw Error("limit");
            funding = await getPrivyFunding(
                account,
                owner,
                need,
                spot,
                maxDebit,
                signal
            );
            if (
                !isPrivyFunding(funding) ||
                funding.output < need ||
                !same(funding.owner, owner) ||
                !same(funding.recipient, owner) ||
                funding.destination !== 1
            )
                throw Error("route");
            // Do not accept an outlier even if there is room in a large cap.

            if (
                funding.units > spot + 500_000n ||
                funding.units * 10n < spot * 9n
            )
                throw Error("fee");
        }
        const debit = funding ? funding.units + funding.fee : cost(wei);
        const total = funding
            ? debit + cost(funding.output < wei ? wei - funding.output : 0n)
            : debit;
        if (total > remaining) throw Error("limit");
        if (funding && available < debit) throw Error("funds");
        if (
            !live &&
            (await screenTransfer(
                { action: "allowance", units: cap },
                signal
            )) === "block"
        )
            throw Error("screen");
        const expires = Math.min(
            bird.expires,
            funding?.expires ?? Infinity,
            live?.expires ?? Infinity
        );
        if (rev !== generation || signal.aborted || expires <= now() + 3)
            throw Error("expired");
        valid(s);
        current = Object.freeze({
            bird,
            funding,
            rate,
            balance: available,
            expires,
            cap,
            remaining,
            debit,
            total,
        });
        return current;
    }
    async function sign(review: Review, signal: AbortSignal): Promise<Receipt> {
        if (
            busy ||
            !gesture() ||
            !navigator.locks?.request ||
            !review ||
            review !== current ||
            signal.aborted
        )
            throw Error("inactive");
        busy = true;
        const rev = generation;
        const { bird, funding, cap, expires } = review;
        try {
            return await withTransferLock(owner, async () => {
                valid(bird.sighting);
                const legal = () =>
                    rev === generation &&
                    active() &&
                    same(owner, wallet.address) &&
                    focused() &&
                    !signal.aborted &&
                    current === review &&
                    expires > now() &&
                    (!funding || isPrivyFunding(funding));
                if (!legal() || !gesture()) throw Error("expired");
                if (!grant) {
                    const until = now() + LIFETIME;
                    grant = {
                        budget: birdBudget(owner, cap, until),
                        cap,
                        expires: until,
                    };
                }
                const budget = grant.budget;
                const top = funding && budget.reserveTopUp(funding, now());
                const direct =
                    !funding &&
                    budget.reserveObservation(bird, review.rate, now());
                if (!top && !direct) throw Error("limit");
                let result: Receipt;
                try {
                    if (funding) {
                        // Never pay to move ETH for an observation that has
                        // already migrated while the quote was being read.
                        const pairs = await readBirds(signal);
                        if (
                            !pairs.some(
                                (s) =>
                                    samePair(s, bird.sighting) &&
                                    s.block >= bird.sighting.block &&
                                    s.name === bird.sighting.name &&
                                    s.place === bird.sighting.place &&
                                    s.fee === bird.sighting.fee
                            ) ||
                            !legal()
                        )
                            throw Error("expired");
                        const actionId = await wallet.swap(
                            funding,
                            signal,
                            () => {
                                if (result || !legal()) throw Error("inactive");
                                result = {
                                    step: "funding",
                                    record: recordSwap(funding),
                                };
                                pending = {
                                    hash: funding.reference,
                                    release: (fee, delivered) =>
                                        top.settle(delivered, fee),
                                };
                            },
                            legal
                        );
                        if (result?.step === "funding")
                            result.record = attachAction(
                                result.record,
                                actionId
                            );
                    } else {
                        await wallet.observe(
                            bird,
                            signal,
                            (p) => {
                                if (result || !legal()) throw Error("inactive");
                                result = {
                                    step: "observation",
                                    record: recordObservation(bird, p),
                                };
                                pending = {
                                    hash: p.transaction,
                                    release: () => direct.settle(),
                                };
                            },
                            legal
                        );
                    }
                } catch (error) {
                    if (!result) {
                        clear();
                        throw error;
                    }
                }
                if (!result) {
                    clear();
                    throw Error("unconfirmed");
                }
                return result;
            });
        } finally {
            busy = false;
            current = undefined;
        }
    }

    // Persisted references and hashes are for lookup only. A late receipt can settle its
    // own reservation in this tab, never recreate a grant after a reload.
    async function check(signal: AbortSignal): Promise<Receipt> {
        if (
            !active() ||
            !same(owner, wallet.address) ||
            busy ||
            !navigator.locks?.request
        )
            throw Error("inactive");
        return withTransferLock(owner, async () => {
            const item = unresolved();
            if (!item) throw Error("unconfirmed");
            let tx: string, success: boolean, gas: bigint, delivered: bigint;
            if (item.step === "funding") {
                if (!wallet.swapStatus) throw Error("swap-unavailable");
                const r = await wallet.swapStatus(item.record.receipt, signal);
                if (
                    signal.aborted ||
                    !active() ||
                    !same(owner, wallet.address) ||
                    r.status === "pending"
                )
                    return item;
                if (r.status === "delivered") {
                    if (
                        !(await hasDeliveredEth(owner, r.output, signal)) ||
                        signal.aborted ||
                        !active() ||
                        !same(owner, wallet.address)
                    )
                        return item;
                    delivered = r.output;
                    gas = r.gas;
                }
                item.record = finishSwap(item.record, r);
                tx = item.record.receipt.reference;
                success = r.status === "delivered";
            } else if (item.step === "legacy") {
                const r = await checkRelayReceipt(item.record.receipt, signal);
                if (
                    signal.aborted ||
                    !active() ||
                    !same(owner, wallet.address) ||
                    r.status === "pending"
                )
                    return item;
                item.record = finishDeposit(
                    item.record,
                    r.status === "delivered" ? r : { status: "refund" }
                );
                tx = item.record.receipt.transaction;
                success = r.status === "delivered";
                gas = item.record.gas;
            } else {
                const rec = item.record;
                const state = await checkObservation(
                    rec.sighting,
                    owner,
                    rec.transaction,
                    signal
                );
                if (
                    signal.aborted ||
                    !active() ||
                    !same(owner, wallet.address) ||
                    state === "pending"
                )
                    return item;
                item.record = finishObservation(rec, state);
                tx = rec.transaction;
                success = state === "confirmed";
            }
            if (pending) {
                if (
                    pending.hash !== tx ||
                    !success ||
                    !pending.release(gas, delivered)
                )
                    clear();
                pending = undefined;
            }
            return item;
        });
    }
    return { owner, limit, clear, review, sign, check, unresolved };
}
export type BirdSession = ReturnType<typeof birdSession>;
