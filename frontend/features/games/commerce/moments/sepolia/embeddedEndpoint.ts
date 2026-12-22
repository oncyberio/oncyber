import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { auth } from "@utils/middlewares/authMiddleware";
import { ORIGIN, RECIPIENT, OUSD, same } from "../../mainnet/terms";
import type { EmbeddedApp, EmbeddedIdentity } from "../../mainnet/embedded";
import { principal, deliveryFor } from "./identity";

const request = z.union([
    z.strictObject({ action: z.literal("available") }),
    z.strictObject({
        action: z.literal("verify"),
        token: z.string().min(16).max(8192),
    }),
]);

async function identify(account: string) {
    const { db, auth: firebase } = await import("@utils/firebaseAdmin");
    const doc = await db.collection("users").doc(account).get();
    if (!doc.exists) throw Error("account");
    const data = doc.data()!;
    if (data.type !== "web2") return principal(account, data, []);
    const google = await firebase().getUser(account);
    if (google.disabled) throw Error("account");
    const links = await doc.ref.collection("linkedAccounts").limit(65).get();
    if (links.size > 64) throw Error("account");
    return principal(
        account,
        data,
        links.docs.map((l) => ({ id: l.id, data: l.data() })),
        google.providerData.find((p) => p.providerId === "google.com")?.uid
    );
}

// This endpoint attests the active user and signer only. It cannot create a
// wallet, handle a game message, hold a user signing key or send a payment.
export default async function embedded(
    req: NextApiRequest,
    res: NextApiResponse<EmbeddedApp | EmbeddedIdentity>
) {
    res.setHeader("Cache-Control", "private, no-store");
    const env = process.env;
    const appId = env.PRIVY_TEMPO_APP_ID,
        appSecret = env.PRIVY_TEMPO_APP_SECRET;
    if (
        env.VERCEL !== "1" ||
        env.VERCEL_ENV !== "preview" ||
        env.VERCEL_GIT_REPO_OWNER !== "oncyberio" ||
        env.VERCEL_GIT_REPO_SLUG !== "oncyber" ||
        env.VERCEL_GIT_COMMIT_REF !== "dev-commerce" ||
        env.VERCEL_GIT_PULL_REQUEST_ID ||
        env.GAME_TEMPO_MAINNET === "off" ||
        env.PRIVY_GAME_WALLET !== "tempo-mainnet" ||
        !appId ||
        !appSecret ||
        appId === env.PRIVY_APP_ID ||
        req.method !== "POST" ||
        req.headers.origin !== ORIGIN ||
        req.headers.host !== new URL(ORIGIN).host ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-oc-embedded"] !== "1" ||
        req.headers.authorization ||
        Object.keys(req.query).length
    )
        return res.status(404).end();

    const parsed = request.safeParse(req.body);
    if (!parsed.success) return res.status(400).end();
    try {
        // Never let a Privy bearer in the body stand in for the Oncyber cookie.
        const account = await auth({
            headers: req.headers,
            query: {},
            cookies: req.cookies,
            method: "POST",
        });
        if (
            typeof account !== "string" ||
            !account ||
            account.includes("/") ||
            account.length > 128
        )
            return res.status(403).end();
        const person = await identify(account);
        const app = { appId, account, method: person.method };
        if (parsed.data.action === "available") return res.json(app);

        const { PrivyClient } = await import("./provider");
        const privy = new PrivyClient({ appId, appSecret });
        const verified = await privy
            .utils()
            .auth()
            .verifyAccessToken(parsed.data.token);
        const user = await privy.users()._get(verified.user_id);
        if (user.is_guest || user.frozen_at || user.id !== verified.user_id)
            return res.status(403).end();
        const result = deliveryFor(
            person,
            user.id,
            user.linked_accounts,
            "tempo"
        );
        if (result.needs === "link") return res.status(403).end();
        if (result.needs === "create")
            return res.json({ ...app, subject: user.id, needs: "create" });

        if (
            !result.walletId ||
            same(result.wallet, account) ||
            same(result.wallet, person.parent) ||
            same(result.wallet, RECIPIENT) ||
            same(result.wallet, OUSD)
        )
            return res.status(403).end();
        return res.json({
            ...app,
            subject: user.id,
            needs: "ready",
            wallet: result.wallet,
            walletId: result.walletId,
        });
    } catch {
        // Provider errors may contain credentials and identity information.
        return res.status(403).end();
    }
}
