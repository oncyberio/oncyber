import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "@utils/middlewares/authMiddleware";
import {
    readPublishedGame,
    publishedGameLive,
    publishingEnabled,
    registeredGameFrame,
    servedRelease,
} from "@features/games/publish/publishedGames";
import { parkDeployment } from "@features/games/lunaParkServer";
import {
    gameKillSwitch,
    killSwitchForRelease,
} from "@features/games/health/gameDisabled";
import {
    socialRequest,
    serveSocial,
} from "@features/games/commerce/social/service";
import { canonicalAccount } from "@features/games/commerce/social/tipKey";
import { LedgerError } from "@features/games/commerce/social/ledger";
import { catalogFor, PARK_ID } from "@features/games/commerce/social/catalog";
import { previewSite } from "@features/games/commerce/moments/previewSite";

export const config = { api: { bodyParser: { sizeLimit: "6kb" } } };
export function sandboxRequest(req: NextApiRequest) {
    const { origin, host } = req.headers;
    try {
        new URL(origin);
    } catch {
        return false;
    }
    if (
        process.env.GAME_SOCIAL_COMMERCE !== "sandbox" ||
        !origin ||
        !previewSite(origin) ||
        host !== new URL(origin).host ||
        req.method !== "POST" ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-oc-social"] !== "1" ||
        req.headers.authorization ||
        Object.keys(req.query).length
    )
        return false;
    if (process.env.VERCEL_ENV)
        return (
            process.env.VERCEL_ENV === "preview" &&
            process.env.VERCEL_GIT_COMMIT_REF === "dev-commerce" &&
            process.env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
            process.env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
            !process.env.VERCEL_GIT_PULL_REQUEST_ID &&
            origin === "https://oncyber-git-dev-commerce-oncyber.vercel.app"
        );
    return (
        process.env.NODE_ENV === "development" &&
        !!process.env.FIRESTORE_EMULATOR_HOST &&
        ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)
    );
}

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    if (!sandboxRequest(req) || !publishingEnabled())
        return res.status(404).end();
    const result = socialRequest.safeParse(req.body);
    if (!result.success) return res.status(400).json({ error: "invalid" });
    const data = result.data;
    const { game, release } = data;
    try {
        const raw = await auth({
            headers: req.headers,
            cookies: req.cookies,
            method: "POST",
            query: {},
        });
        if (
            !raw ||
            typeof raw !== "string" ||
            raw.includes("/") ||
            raw.length > 128
        )
            return res.status(401).end();
        const account = canonicalAccount(raw);
        const { db } = await import("@utils/firebaseAdmin");
        const out = await db.runTransaction(async (tx) => {
            const published = await tx.get(
                db.collection("publishedGames").doc(game)
            );
            const record = readPublishedGame(published.data());
            if (
                !record ||
                record.id !== game ||
                !publishedGameLive(record) ||
                !servedRelease(record, record.current) ||
                killSwitchForRelease(gameKillSwitch(game), record.current)
                    .paused
            )
                throw new LedgerError("unavailable");
            const frame = registeredGameFrame(record);
            const branch =
                data.branch && game === PARK_ID && parkDeployment(req.headers);
            if (
                data.branch
                    ? !branch || branch.release !== release
                    : frame.release !== release
            )
                throw new LedgerError("unavailable");
            const policies = await tx.get(
                db.collection("gameSandboxPolicies").doc(game)
            );
            const policy = policies.data();
            if (policy?.disabled === true) throw new LedgerError("unavailable");
            const roomGame = data.branch
                ? game + "--dev-commerce-" + release
                : game;
            const store = db.collection("gameSandboxLedger");
            const io = {
                async get(key: string) {
                    return (await tx.get(store.doc(key))).data();
                },
                set(key: string, value: Record<string, unknown>) {
                    tx.set(store.doc(key), value);
                },
                async name(id: string) {
                    return (await tx.get(db.collection("users").doc(id))).data()
                        ?.username;
                },
            };
            return serveSocial(
                io,
                {
                    game,
                    roomGame,
                    release,
                    account,
                    now: Date.now(),
                    creator: canonicalAccount(record.owner),
                    products: catalogFor(
                        game,
                        branch ? undefined : frame.products
                    ),
                    // Only an administratively approved split for this exact publisher can route credits.
                    splits:
                        policy?.owner === record.owner
                            ? policy.splits
                            : undefined,
                    rewards:
                        policy?.owner === record.owner &&
                        policy?.targets === true
                            ? { id: "targets-v1", cap: 10000 }
                            : undefined,
                    tempo:
                        process.env.PRIVY_GAME_WALLET === "moderato" &&
                        process.env.GAME_TEMPO_TIPS === "moderato",
                },
                data
            );
        });
        return res.status(200).json(out);
    } catch (error) {
        if (error instanceof LedgerError)
            return res.status(409).json({ error: error.code });
        return res.status(403).json({ error: "unavailable" });
    }
}
