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
import type { ParkFunds, VisitFunds } from "../commerce/mainnet/visitFunds";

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
    account: string,
    park?: ParkFunds
) {
    const owner = wallet.address;
    type Budget = ReturnType<typeof birdBudget>;
    let grant: {
        budget: Budget;
        cap: bigint;
        expires: number;
        funds?: VisitFunds;
    };
    let current: Review;
    // An approval lives only in the original open checkout. A stored receipt
    // can prove delivery but can never recreate the authority to observe.
    let paid: { review: Review; signal: AbortSignal; delivered: bigint };
    let pending: {
        hash: string;
        release: (
            fee?: bigint,
            delivered?: bigint,
            lookup?: AbortSignal
        ) => boolean;
    };
    let busy = false;
    let generation = 0;
    function forget() {
        generation++;
        grant = undefined;
        current = undefined;
        paid = undefined;
        pending = undefined;
    }
    function clear() {
        if (park && grant?.funds) park.remove(grant.funds);
        forget();
    }
    function join(funds: VisitFunds) {
        const { cap, expires } = funds;
        grant = {
            funds,
            cap,
            expires,
            budget: birdBudget(owner, cap, expires, funds),
        };
    }
    function limit() {
        const shared = park?.current();
        if (grant && (grant.expires <= now() || grant.funds !== shared))
            forget();
        if (!grant && shared && same(shared.owner, owner)) join(shared);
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
        paid = undefined;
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
        // Unused ETH stays in the player's wallet. No change to the
        // original transaction's fee ceiling is allowed after review.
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
    function sign(review: Review, signal: AbortSignal) {
        return submit(review, signal);
    }

    async function finishPurchase(review: Review, signal: AbortSignal) {
        const approval = paid;
        paid = undefined;
        if (
            !approval ||
            approval.review !== review ||
            approval.signal !== signal ||
            busy ||
            current ||
            signal.aborted ||
            !active() ||
            !same(owner, wallet.address) ||
            !focused() ||
            review.expires <= now() ||
            !limit()
        )
            return;
        current = review;
        return submit(review, signal, approval.delivered);
    }

    async function submit(
        review: Review,
        signal: AbortSignal,
        delivered?: bigint
    ): Promise<Receipt> {
        const continuing = delivered !== undefined;
        if (
            busy ||
            !(continuing ? focused() : gesture()) ||
            !navigator.locks?.request ||
            !review ||
            review !== current ||
            signal.aborted
        )
            throw Error("inactive");
        busy = true;
        const rev = generation;
        const { bird, cap, expires } = review;
        const funding = continuing ? undefined : review.funding;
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
                    (!park || park.current() === grant?.funds) &&
                    expires > now() &&
                    (!review.funding || isPrivyFunding(review.funding));
                if (!legal() || (!continuing && !gesture()))
                    throw Error("expired");
                if (continuing) {
                    const due = bird.sighting.fee + bird.gas;
                    if (
                        !grant ||
                        grant.cap !== cap ||
                        grant.expires <= now() ||
                        !review.funding ||
                        delivered < review.funding.output ||
                        grant.budget.cost(due, review.rate) >
                            review.total - review.debit ||
                        !(await hasDeliveredEth(owner, due, signal)) ||
                        !legal()
                    )
                        throw Error("expired");
                }
                if (!grant && park) {
                    join(park.start(cap));
                    if (!legal()) throw Error("expired");
                } else if (!grant) {
                    const until = now() + LIFETIME;
                    grant = {
                        budget: birdBudget(owner, cap, until),
                        cap,
                        expires: until,
                    };
                }
                const { budget, funds } = grant;
                const top = funding && budget.reserveTopUp(funding, now());
                // Only the balance used for accounting changes. The signer
                // must still hold the exact reviewed transaction and nonce.
                const funded = continuing
                    ? Object.freeze({
                          ...bird,
                          balance: bird.sighting.fee + bird.gas,
                      })
                    : bird;
                const direct =
                    !funding &&
                    budget.reserveObservation(funded, review.rate, now());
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
                    }
                    if (funds?.persistent) {
                        // A prepaid mint may cost zero additional dollars.
                        // Its reserved ETH still has to survive a reload.
                        await funds.beforeSign();
                        if (!legal()) throw Error("expired");
                    }
                    if (funding) {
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
                                    release: (fee, fill, lookup) => {
                                        if (!top.settle(fill, fee))
                                            return false;
                                        if (
                                            lookup === signal &&
                                            !signal.aborted &&
                                            rev === generation &&
                                            focused() &&
                                            result?.step === "funding" &&
                                            result.record.receipt.actionId &&
                                            fill >= funding.output &&
                                            fee !== undefined &&
                                            fee <= funding.fee
                                        )
                                            paid = {
                                                review,
                                                signal,
                                                delivered: fill,
                                            };
                                        return true;
                                    },
                                };
                            },
                            legal,
                            bird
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
                            legal,
                            continuing ? review.funding : undefined
                        );
                    }
                } catch (error) {
                    if (!result) {
                        if (grant?.budget === budget) clear();
                        throw error;
                    }
                }
                if (!result) {
                    if (grant?.budget === budget) clear();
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
                const reservation = pending;
                pending = undefined;
                if (
                    reservation.hash !== tx ||
                    !success ||
                    !reservation.release(gas, delivered, signal)
                ) {
                    clear();
                } else if (grant?.funds?.persistent) {
                    const { funds } = grant;
                    try {
                        await funds.flush();
                    } catch {
                        // The receipt is final. Stop future spending,
                        // including automatic continuation of a funded mint.
                        if (grant?.funds === funds) clear();
                    }
                }
            }
            return item;
        });
    }
    return {
        owner,
        limit,
        clear,
        detach: forget,
        review,
        sign,
        finishPurchase,
        check,
        unresolved,
    };
}
export type BirdSession = ReturnType<typeof birdSession>;
