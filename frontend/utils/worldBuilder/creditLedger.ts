import { createHash } from "crypto";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "@utils/firebaseAdmin";
import {
    MAX_EDIT_MICROS,
    type CreditOrder,
} from "@features/world-builder/credits";

export const insufficient =
    "Add credits to use AI. A build reserves $0.02. Quick edits are free.";
export const balances = (owner: string) =>
    db
        .collection("worldBuilderCredits")
        .doc(createHash("sha256").update(owner).digest("hex"));

export type Balance = {
    balanceMicros: number;
    heldMicros: number;
    pending?: CreditOrder;
    recoverable?: CreditOrder[];
    lastOrderAt?: number;
};

export function micros(raw: unknown) {
    if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0)
        throw new Error("Invalid builder credit balance.");
    return raw;
}

export function readBalance(data?: FirebaseFirestore.DocumentData): Balance {
    if (!data) return { balanceMicros: 0, heldMicros: 0 };
    micros(data.balanceMicros);
    micros(data.heldMicros);
    return data as Balance;
}

// This is the purchaser's money. The provider's shared daily allowance
// and request limits are independent and never replenish this balance.
export type Invoice = {
    chargeMicros: number;
    basis: "reported" | "catalog" | "unpriced";
    model: string;
    provider: string;
};
export type Funding = { jobId: string; micros: number };

export async function holdCredits(
    tx: Transaction,
    owner: string,
    jobId: string
): Promise<Funding> {
    const account = balances(owner);
    const balance = readBalance((await tx.get(account)).data());
    if (balance.balanceMicros < MAX_EDIT_MICROS) throw new Error(insufficient);
    tx.set(account, {
        ...balance,
        balanceMicros: balance.balanceMicros - MAX_EDIT_MICROS,
        heldMicros: micros(balance.heldMicros + MAX_EDIT_MICROS),
    });
    return { jobId, micros: MAX_EDIT_MICROS };
}

/** Called in the same transaction that closes the job. A cancelled or
 * failed job, including a timed-out lease, releases the whole hold. */
export async function closeHold(
    tx: Transaction,
    owner: string,
    projectId: string,
    funding: Funding,
    invoice?: Invoice
) {
    const account = balances(owner);
    const balance = readBalance((await tx.get(account)).data());
    const reserved = micros(funding.micros);
    const charged = Math.min(reserved, micros(invoice?.chargeMicros ?? 0));
    tx.set(account, {
        ...balance,
        balanceMicros: micros(balance.balanceMicros + reserved - charged),
        heldMicros: micros(balance.heldMicros - reserved),
    });
    tx.set(db.collection("worldBuilderCreditUsage").doc(funding.jobId), {
        owner,
        projectId,
        reserved,
        charged,
        ...(invoice ? { invoice } : {}),
        closedAt: Date.now(),
    });
}
