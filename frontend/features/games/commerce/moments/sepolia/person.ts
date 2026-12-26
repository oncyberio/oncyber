// Server only. Who an Oncyber account is, from the site's own records.
import { address } from "../../mainnet/terms";
import { principal } from "./identity";

export async function identify(account: string) {
    const { db, auth: firebase } = await import("@utils/firebaseAdmin");
    const ref = db.collection("users").doc(account);
    const readGoogle = () => firebase().getUser(account);
    const readLinks = () => ref.collection("linkedAccounts").limit(65).get();
    // Anyone who isn't known by a wallet address signed in with Google. None
    // of their three reads needs another's answer, so they start together.
    const early = !address(account) && {
        google: readGoogle(),
        links: readLinks(),
    };
    if (early) {
        early.google.catch(() => {});
        early.links.catch(() => {});
    }
    const doc = await ref.get();
    if (!doc.exists) throw Error("account");
    const data = doc.data()!;
    if (data.type !== "web2")
        return { person: principal(account, data, []), googleEmail: undefined };
    const google = await (early ? early.google : readGoogle());
    if (google.disabled) throw Error("account");
    const links = await (early ? early.links : readLinks());
    if (links.size > 64) throw Error("account");
    const provider = google.providerData.find(
        (p) => p.providerId === "google.com"
    );
    const person = principal(
        account,
        data,
        links.docs.map((l) => ({ id: l.id, data: l.data() })),
        provider?.uid
    );
    return { person, googleEmail: provider?.email };
}
