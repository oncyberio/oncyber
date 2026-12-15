import { createHash } from "crypto";
import type { Entry, Store } from "./service";
import type { Firestore } from "firebase-admin/firestore";

export function ledger(db: Firestore, account: string): Store {
    // This collection is strictly server-only. Never persist JWTs, PNGs or signatures.
    const entries = db.collection("privateMomentTrials");
    const day = new Date().toISOString().slice(0, 10);
    const budget = entries.doc("total-" + day);
    const user = entries.doc(
        day + "-" + createHash("sha256").update(account).digest("hex")
    );
    const ttl = () => new Date(Date.now() + 3 * 86400000);
    return {
        async reserve() {
            await db.runTransaction(async (tx) => {
                const [all, one] = await tx.getAll(budget, user);
                const a = all.get("count") ?? 0,
                    b = one.get("count") ?? 0;
                if (a >= 25 || b >= 3) throw Error("Trial limit reached");
                tx.set(budget, { count: a + 1, expires: ttl() });
                tx.set(user, { count: b + 1, expires: ttl() });
            });
        },
        async create(e) {
            await entries.doc(e.card.nonce).create({ ...e, expires: ttl() });
        },
        async read(nonce) {
            const snapshot = await entries.doc(nonce).get();
            if (
                !snapshot.exists ||
                snapshot.get("expires").toMillis() < Date.now()
            )
                throw Error("Unknown intent");
            return snapshot.data() as Entry;
        },
        async claim(entry) {
            return db.runTransaction(async (tx) => {
                const ref = entries.doc(entry.card.nonce);
                const snapshot = await tx.get(ref);
                if (
                    snapshot.get("state") !== "ready" ||
                    snapshot.get("account") !== account ||
                    snapshot.get("subject") !== entry.subject ||
                    snapshot.get("card.deadline") <= Date.now() / 1000
                )
                    return false;
                tx.update(ref, { state: "submitting" });
                return true;
            });
        },
        async sent(entry, hash) {
            await entries.doc(entry.card.nonce).update({ state: "sent", hash });
        },
    };
}
