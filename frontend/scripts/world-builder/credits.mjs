// Read-only treasury report. Aggregate in Firestore so no prompts, account
// identifiers, addresses or individual payments leave the database.
import { cert, initializeApp } from "firebase-admin/app";
import { AggregateField, getFirestore } from "firebase-admin/firestore";

async function report() {
    const projectId =
        process.env.FIREBASE_ADMIN_PROJECT_ID ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId)
        throw Error("Set the Firebase project ID for this deployment.");
    const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;
    const app = initializeApp({
        projectId,
        ...(clientEmail &&
            privateKey && {
                credential: cert({ projectId, clientEmail, privateKey }),
            }),
    });
    const db = getFirestore(app);
    const sum = (name, field) =>
        db.collection(name).aggregate({ total: AggregateField.sum(field) });
    // One snapshot covers both sides of purchases and concurrent job holds.
    const totals = await db.runTransaction(
        async (tx) => {
            const values = [];
            for (const query of [
                sum("worldBuilderCreditPayments", "grossMicros"),
                sum("worldBuilderCreditPayments", "feeMicros"),
                sum("worldBuilderCreditPayments", "creditMicros"),
                sum("worldBuilderCreditUsage", "charged"),
                sum("worldBuilderCredits", "balanceMicros"),
                sum("worldBuilderCredits", "heldMicros"),
            ]) {
                const { total } = (await tx.get(query)).data();
                if (!Number.isSafeInteger(total) || total < 0)
                    throw Error("Invalid credit total.");
                values.push(total);
            }
            return values;
        },
        { readOnly: true }
    );
    const [gross, fees, issued, used, available, held] = totals;
    const outstanding = available + held;
    console.log("World builder credits for", projectId);
    for (const [label, value] of Object.entries({
        "Confirmed OUSD": gross,
        "Oncyber fees included (OUSD)": fees,
        "Credits issued (USD)": issued,
        "Credits used (USD)": used,
        "Available (USD)": available,
        "Held for active jobs (USD)": held,
        "Outstanding including holds (USD)": outstanding,
    }))
        console.log(label, (value / 1_000_000).toFixed(6));
    if (gross !== fees + issued || issued !== used + outstanding)
        throw Error(
            "Credit totals do not reconcile. Review the payment and usage records."
        );
}

report().catch((error) => {
    console.error("Unable to reconcile builder credits.", error.message);
    process.exitCode = 1;
});
