import { createHash } from "crypto";
import { db } from "@utils/firebaseAdmin";

const visit = (owner: string) =>
    db
        .collection("worldBuilderCreditVisits")
        .doc(createHash("sha256").update(owner).digest("hex"));
const digest = (id: string) => createHash("sha256").update(id).digest("hex");
const lifetime = 10 * 60_000;

// Only the signed-in studio can issue a short-lived checkout visit. The
// token can neither select an account nor set prices or destinations.
export async function verifyVisit(owner: string, id: string, buying = false) {
    const now = Date.now();
    const grant = (await visit(owner).get()).data();
    if (
        !grant ||
        grant.rail !== "base-usdc" ||
        (buying && grant.recoveryOnly !== false) ||
        grant.token !== digest(id) ||
        !Number.isSafeInteger(grant.expiresAt) ||
        grant.expiresAt <= now ||
        grant.expiresAt > now + lifetime + 5000
    )
        throw new Error("Open credits from the same account in Cloud Maker.");
}
