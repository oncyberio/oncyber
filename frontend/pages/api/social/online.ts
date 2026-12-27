import type { NextApiRequest, NextApiResponse } from "next";
import { getAccountDoc } from "@api/accounts/authenticate/utils/link";
import { canonicalAccountId } from "@utils/accountIdentity";
import { db } from "@utils/firebaseAdmin";
import { auth } from "@utils/middlewares/authMiddleware";
import { askFriends } from "@utils/socialService";

/** As many as the chat's bubble has dots (features/social/ChatBubble). */
const MOST = 3;

type Friend = { uid: string; name: string; online?: boolean };

/** Their pictures, as their profiles have them. */
async function portraits(friends: Friend[]) {
    if (!friends.length) return [];
    const accounts = await db.getAll(
        ...friends.map(({ uid }) => db.collection("users").doc(uid)),
        { fieldMask: ["avatar"] }
    );
    return friends.map(({ uid, name }, index) => {
        const avatar = accounts[index]?.data()?.avatar?.trim?.();
        return {
            id: uid,
            name,
            avatar: /^(https:\/\/|\/(?!\/))/.test(avatar) ? avatar : undefined,
        };
    });
}

/**
 * The visitor's friends who are online, for the chat's bubble over a world.
 * `none` where there is no use in asking again: a guest, somebody without
 * friends, or a site that keeps none. Who hides from their friends is never
 * online here, since the friends service itself says who is.
 */
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("cache-control", "private, no-store");
    if (req.method !== "GET") {
        res.setHeader("allow", "GET");
        return res.status(405).end();
    }
    const none = () => res.json({ people: [], none: true });
    if (!process.env.SOCIAL_SERVICE_SECRET) return none();
    const subject = await auth(req).catch(() => null);
    if (!subject) return none();
    try {
        const account = await getAccountDoc(subject);
        if (!account) return none();
        const viewer = {
            uid: await canonicalAccountId(account.id),
            name: account.data()?.username || "Oncyber visitor",
        };
        const { friends } = await askFriends(viewer, "list");
        if (!Array.isArray(friends) || !friends.length) return none();
        // A list that doesn't say who is online: the snapshot does. It also
        // gives an account its friend code, which who has friends has.
        const said = friends.some(({ online }) => typeof online === "boolean")
            ? friends
            : (await askFriends(viewer, "snapshot")).friends ?? [];
        const online: Friend[] = said.filter((one: Friend) => one.online);
        return res.json({ people: await portraits(online.slice(0, MOST)) });
    } catch {
        return res.status(503).end();
    }
}
