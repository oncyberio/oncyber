import { randomUUID } from "crypto";
import {
    MAX_EDIT_MICROS,
    type CreditOrder,
} from "@features/world-builder/credits";
import { balances, readBalance, insufficient } from "./creditLedger";
import { checkoutTerms } from "./checkoutConfig";
import { db } from "@utils/firebaseAdmin";
import {
    checkAiAccess,
    countAiRequest,
    dailyUsage,
    dayKey,
    type AiAccess,
    type AiUsage,
} from "@utils/worldScripts/server";
import {
    atCeiling,
    availableMicros,
    grayGet,
    grayLimits,
    million,
    requestHold,
    type Limits,
} from "./gray";

const daily = (day: string) => db.collection("aiUsageDaily").doc("gray." + day);
const ledger = (id: string) => db.collection("aiUsage").doc(id);
const unavailable = "Cloud AI is unavailable. Quick edits still work.";
const exhausted = "Today's AI budget is used up. Quick edits still work.";
const amount = (n: unknown = 0) => {
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0)
        throw new Error("Invalid budget record.");
    return n;
};

export function builderProvider() {
    return process.env.WORLD_BUILDER_PROVIDER?.trim() || "openrouter";
}

type Access = AiAccess & {
    budget?: { remainingUsd: number; limitUsd: number };
};

type PersonalCredits = {
    balanceMicros: number;
    heldMicros: number;
    pending?: CreditOrder;
    recoverable?: CreditOrder[];
    checkout?: { origin: string; recipient: string };
};

export async function checkBuilderAccess(
    userId: string
): Promise<Access & { credits?: PersonalCredits }> {
    const [access, snapshot] = await Promise.all([
        providerAccess(userId),
        balances(userId).get(),
    ]);
    const { balanceMicros, heldMicros, pending, recoverable } = readBalance(
        snapshot.data()
    );
    const checkout = access.allowed ? checkoutTerms() : undefined;
    return {
        ...access,
        ...(access.allowed && balanceMicros < MAX_EDIT_MICROS
            ? { allowed: false, reason: insufficient }
            : {}),
        credits: {
            balanceMicros,
            heldMicros,
            ...(pending && { pending }),
            ...(recoverable?.length && { recoverable }),
            ...(checkout && { checkout }),
        },
    };
}

// A worker with a funded job rechecks provider access independently of
// unreserved funds. The last two cents may already be held for this job.
export async function providerAccess(userId: string): Promise<Access> {
    const provider = builderProvider();
    if (provider === "openrouter") return checkAiAccess(userId);
    const limits = grayLimits();
    const configured =
        provider === "gray" &&
        !!limits &&
        !!process.env.GRAY_API_KEY?.trim() &&
        !!process.env.WORLD_BUILDER_MODEL?.trim();
    const access = await checkAiAccess(userId, configured);
    if (!configured || !access.earlyAccess) return access;
    const day = dayKey();
    const [person, total] = await Promise.all([
        dailyUsage(userId, day).get(),
        daily(day).get(),
    ]);
    const remaining = Math.max(
        0,
        limits.personal - amount(person.data()?.grayMicros)
    );
    const shared = total.data();
    const empty =
        !remaining ||
        !limits.request ||
        amount(shared?.spent) + amount(shared?.pending) >= limits.shared;
    return {
        ...access,
        ...(empty && access.allowed
            ? { allowed: false, reason: exhausted }
            : {}),
        budget: {
            remainingUsd: remaining / million,
            limitUsd: limits.personal / million,
        },
    };
}

// A balance check at checkout prevents taking payments while the shared
// Gray account is drained. Workers still reserve each attempt independently.
export async function checkPurchaseAccess(userId: string) {
    const access = await providerAccess(userId);
    if (!access.allowed) throw new Error(access.reason);
    if (builderProvider() !== "gray") return;
    const limits = grayLimits();
    try {
        const [key, total] = await Promise.all([
            grayGet("key", process.env.GRAY_API_KEY?.trim()),
            daily(dayKey()).get(),
        ]);
        const free =
            availableMicros(key, limits.floor) - amount(total.data()?.pending);
        if (free >= Math.min(MAX_EDIT_MICROS, limits.request)) return;
    } catch {
        // Keep key, provider response and treasury balance private.
    }
    throw new Error("Credit purchases are temporarily unavailable.");
}

type Hold = {
    id: string;
    day: string;
    micros: number;
    limits: Limits;
};

type Reservation =
    | { allowed: false; reason: string }
    | { allowed: true; hold: Hold };

/**
 * Reserve the full estimated exposure before the inference call. Even a
 * worker that exits between dispatch and settlement leaves a counted hold.
 * Firestore may replay its transaction, so all network calls are outside.
 */
export async function reserveGray(
    userId: string,
    experienceId: string,
    input: { brief: string; context: string; maxTokens: number; model: string },
    limits: Limits
): Promise<Reservation> {
    const micros = requestHold(
        limits,
        input.brief,
        input.context,
        input.maxTokens
    );
    const deny = (reason: string): Reservation => ({ allowed: false, reason });
    if (micros > limits.request)
        return deny(
            "This request exceeds the AI cost limit. Try a shorter change."
        );
    const now = new Date();
    const day = dayKey(now);
    const total = daily(day),
        personal = dailyUsage(userId, day);
    // Deduct both unsettled calls and any charges settled while /key was
    // in flight. Two workers seeing the same balance can't each spend it.
    // At UTC rollover a previous-day worker may still be inside its 70s
    // lease. Its hold affects available credit but not today's allowance.
    const rollover = now.getUTCHours() === 0 && now.getUTCMinutes() < 2;
    const yesterday = rollover
        ? daily(dayKey(new Date(now.getTime() - 86400000)))
        : null;
    const [snapshot, previous] = await Promise.all([
        total.get(),
        yesterday?.get(),
    ]);
    const before = amount(snapshot.data()?.spent);
    const oldHolds = amount(previous?.data()?.pending);
    let available: number;
    try {
        const key = await grayGet("key", process.env.GRAY_API_KEY.trim());
        available = availableMicros(key, limits.floor);
    } catch {
        return deny(unavailable);
    }
    const hold = { id: randomUUID(), micros, day, limits };
    return db.runTransaction(async (tx): Promise<Reservation> => {
        const [account, rollup] = await Promise.all([
            tx.get(personal),
            tx.get(total),
        ]);
        const used = amount(account.data()?.grayMicros);
        const spent = amount(rollup.data()?.spent);
        const pending = amount(rollup.data()?.pending);
        if (dayKey() !== day || spent < before) return deny(unavailable);
        if (
            used + micros > limits.personal ||
            spent + pending + micros > limits.shared
        )
            return deny(exhausted);
        if (oldHolds + pending + micros + spent - before > available)
            return deny(unavailable);
        const count = countAiRequest(tx, userId, day, account.data()?.requests);
        if (!count.allowed) return deny(count.reason);
        tx.set(personal, { grayMicros: used + micros }, { merge: true });
        tx.set(total, { day, spent, pending: pending + micros });
        tx.set(ledger(hold.id), {
            userId,
            experienceId,
            feature: "world-builder",
            provider: "gray",
            model: input.model,
            day,
            createdAt: Date.now(),
            holdMicros: micros,
            status: "pending",
        });
        return { allowed: true, hold };
    });
}

function chargeFor(hold: Hold, usage: AiUsage) {
    const { costUsd, promptTokens, completionTokens } = usage;
    if (
        costUsd != null &&
        costUsd > 0 &&
        Number.isSafeInteger(Math.ceil(costUsd * million))
    )
        return { micros: Math.ceil(costUsd * million), basis: "reported" };
    if (
        [promptTokens, completionTokens].every(
            (n) => Number.isSafeInteger(n) && n > 0
        )
    )
        return {
            micros: atCeiling(hold.limits, promptTokens, completionTokens),
            basis: "rate-cap",
        };
    return { micros: hold.micros, basis: "full-hold" };
}

// Settle the original UTC day exactly once. A failed model response can
// still cost money. Unknown usage must never be recorded as free usage.
export async function settleGray(hold: Hold, usage: AiUsage) {
    const { id, day, micros } = hold;
    const bill = chargeFor(hold, usage);
    const personal = dailyUsage(usage.userId, day),
        total = daily(day),
        row = ledger(id);
    await db.runTransaction(async (tx) => {
        const [entry, account, rollup] = await Promise.all([
            tx.get(row),
            tx.get(personal),
            tx.get(total),
        ]);
        if (entry.data()?.status !== "pending") return;
        if (
            entry.data().userId !== usage.userId ||
            entry.data().holdMicros !== micros
        )
            throw new Error("Mismatched budget hold.");
        tx.set(
            personal,
            {
                grayMicros: amount(
                    amount(account.data()?.grayMicros) - micros + bill.micros
                ),
                costUsd: (account.data()?.costUsd || 0) + (usage.costUsd || 0),
            },
            { merge: true }
        );
        tx.set(
            total,
            {
                spent: amount(rollup.data()?.spent) + bill.micros,
                pending: amount(amount(rollup.data()?.pending) - micros),
            },
            { merge: true }
        );
        tx.set(
            row,
            {
                ...usage,
                status: "settled",
                budgetMicros: bill.micros,
                basis: bill.basis,
            },
            { merge: true }
        );
    });
}
