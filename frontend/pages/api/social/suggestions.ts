import type { NextApiRequest, NextApiResponse } from "next";
import { getAccountDoc } from "@api/accounts/authenticate/utils/link";
import { canonicalAccountId } from "@utils/accountIdentity";
import { isContentHostRequest } from "@utils/contentHostOrigin";
import { auth } from "@utils/middlewares/authMiddleware";
import { contactPolicy } from "@utils/socialPolicyServer";
import { socialServiceHeaders, socialServiceUrl } from "@utils/socialService";

// Only this account has opted into being suggested on Home. Never resolve a
// visitor-supplied handle, a chat session ID or a display name from the room.
const handle = "rayan_oncyber";
async function featured() {
    const account = await getAccountDoc(handle, undefined, "username");
    const data = account?.data();
    if (!account || data?.username !== handle) return null;
    const avatar = typeof data.avatar === "string" ? data.avatar.trim() : "";
    return {
        uid: account.id,
        name: handle,
        avatar: /^(https:\/\/|\/(?!\/))/.test(avatar) ? avatar : "",
    };
}

type Identity = { uid: string; name: string };
async function friends({ uid, name }: Identity, action: string, input = {}) {
    const response = await fetch(socialServiceUrl("/internal/oncyber/social"), {
        method: "POST",
        headers: socialServiceHeaders(),
        signal: AbortSignal.timeout(6000),
        redirect: "error",
        body: JSON.stringify({
            identity: { uid, name },
            operation: "/friends/" + action,
            input,
        }),
    });
    if (!response.ok) throw new Error("SOCIAL_UNAVAILABLE");
    return response.json();
}

// The graph's snapshot also issues a friend code. Loading Home must be
// read-only, and must respect blocks in both directions.
async function eligible(viewer: Identity, target: string) {
    const [policy, { friends: list }, { incoming, outgoing }] =
        await Promise.all([
            contactPolicy(viewer.uid, [target]),
            friends(viewer, "list"),
            friends(viewer, "requests"),
        ]);
    return (
        policy.get(target)?.allowed &&
        [list, incoming, outgoing].every(
            (rows) =>
                Array.isArray(rows) && !rows.some((row) => row.uid === target)
        )
    );
}

// Suppress repeat clicks across tabs on this worker. The service itself
// enforces a single pending request per pair across workers.
const recent = new Map<string, number>();
function repeated(uid: string) {
    const now = Date.now();
    if (recent.get(uid) > now) return true;
    if (recent.size >= 512) recent.delete(recent.keys().next().value);
    recent.set(uid, now + 3000);
    return false;
}

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("cache-control", "private, no-store");
    const send = req.method === "POST";
    if (!send && req.method !== "GET") {
        res.setHeader("allow", "GET, POST");
        return res.status(405).end();
    }
    if (send && !isContentHostRequest(req)) return res.status(403).end();
    const subject = await auth(req).catch(() => null);
    if (send && !subject) return res.status(401).end();
    const canRequest = !!process.env.SOCIAL_SERVICE_SECRET;
    if (send && !canRequest) return res.status(503).end();

    const unavailable = () =>
        send
            ? res.status(409).end()
            : res.json({ guest: !subject, canRequest: false, people: [] });
    try {
        const [person, account] = await Promise.all([
            featured(),
            subject ? getAccountDoc(subject) : null,
        ]);
        if (!person || (subject && !account)) return unavailable();
        if (send && req.body?.uid !== person.uid) return unavailable();
        const viewer = account && {
            uid: await canonicalAccountId(account.id),
            name: account.data()?.username || "Oncyber visitor",
        };
        if (viewer?.uid === person.uid) return unavailable();
        if (send && repeated(viewer.uid)) return res.status(429).end();
        if (canRequest) {
            // A stale profile may refer to a merged account. Never silently
            // switch a request to a different recipient.
            if ((await canonicalAccountId(person.uid)) !== person.uid)
                return unavailable();
            const [allowed, { privacy }] = await Promise.all([
                viewer ? eligible(viewer, person.uid) : true,
                friends(person, "privacy"),
            ]);
            if (!allowed || privacy?.friendRequests !== "everyone")
                return unavailable();
        }
        if (!send)
            return res.json({ guest: !viewer, canRequest, people: [person] });

        // A request requires a code. Resolve it only for the server-selected
        // recipient, after a deliberate click and fresh account checks. The
        // caller never sees it and the recipient still has to accept.
        const { code } = await friends(person, "code");
        if (!code || typeof code !== "string") return unavailable();
        const result = await friends(viewer, "request", { code });
        if (!result.ok || result.status !== "pending") return unavailable();
        return res.json({ ok: true, status: "pending" });
    } catch {
        return res.status(503).end();
    }
}

export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };
