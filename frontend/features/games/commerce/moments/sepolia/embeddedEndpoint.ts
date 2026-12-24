import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { hasGameLogin } from "@utils/auth/gameLogin";
import { auth } from "@utils/middlewares/authMiddleware";
import { ORIGIN, RECIPIENT, OUSD, MAX_CAP, same } from "../../mainnet/terms";
import origins from "../../mainnet/origins.json";
import { readSwapQuote, type SwapQuote } from "./swapQuote";
import type { EmbeddedApp, EmbeddedIdentity } from "../../mainnet/embedded";
import type { PreviewIssue } from "../../mainnet/previewIssues";
import {
    tempoEmbeddedEnabled,
    tempoOrigin,
    tempoPrivyApp,
} from "../../mainnet/serverConfig";
import { GameWalletConflict, gameSession, gameSubject } from "./oncyberSession";
import { principal, deliveryFor } from "./identity";
import { tempoSigner, profileBalance } from "./tempoAccount";

const request = z.union([
    z.strictObject({ action: z.literal("available") }),
    z.strictObject({
        action: z.literal("balance"),
        account: z.string().min(1).max(128),
    }),
    z.strictObject({
        action: z.literal("swapQuote"),
        account: z.string().min(1).max(128),
        units: z
            .string()
            .refine((s) => /^[1-9]\d{0,7}$/.test(s) && BigInt(s) <= MAX_CAP),
    }),
    z.strictObject({
        action: z.literal("session"),
        account: z.string().min(1).max(128),
        appId: z.string().min(1).max(128),
    }),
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
    if (data.type !== "web2")
        return { person: principal(account, data, []), googleEmail: undefined };
    const google = await firebase().getUser(account);
    if (google.disabled) throw Error("account");
    const links = await doc.ref.collection("linkedAccounts").limit(65).get();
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

// The host can read the active user's balance, request a price or attest
// their signer. This route cannot create wallets or send payments.
export default async function embedded(
    req: NextApiRequest,
    res: NextApiResponse<
        | EmbeddedApp
        | EmbeddedIdentity
        | SwapQuote
        | { account: string; units: string }
        | { account: string; setupRequired: true; spendableUnits: "0" }
        | (EmbeddedApp & { jwt: string })
        | { issue: PreviewIssue }
    >
) {
    res.setHeader("Cache-Control", "private, no-store");
    if (
        tempoOrigin(process.env) !== ORIGIN ||
        !tempoEmbeddedEnabled(process.env) ||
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
    if (
        parsed.data.action === "swapQuote" &&
        (ORIGIN !== origins.preview ||
            (process.env.VERCEL_TARGET_ENV &&
                process.env.VERCEL_TARGET_ENV !== "preview"))
    )
        return res.status(404).end();
    // Only disclose the setup stage to a signed-in Oncyber visitor.
    // Never forward provider exception messages, wallet data or tokens.
    let stage: PreviewIssue | undefined;
    const deny = (issue: PreviewIssue) => {
        if (!stage) return res.status(403).end();
        const unavailable =
            issue === "preview-provider" || issue === "preview-credentials";
        return res.status(unavailable ? 503 : 403).json({ issue });
    };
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
            account.length > 128 ||
            ("account" in parsed.data && parsed.data.account !== account)
        )
            return res.status(403).end();
        const { person, googleEmail } = await identify(account);
        const credentials = tempoPrivyApp(process.env);
        if (!credentials) {
            // No checkout is possible here. This is the amount usable in
            // this preview, never an assertion about the on-chain balance.
            if (parsed.data.action === "balance")
                return res.json({
                    account,
                    setupRequired: true,
                    spendableUnits: "0",
                });
            return res.status(503).json({ issue: "preview-app" });
        }
        const key = process.env.PRIVY_GAME_JWT_PRIVATE_KEY;
        const app: EmbeddedApp = {
            appId: credentials.appId,
            account,
            method: person.method,
            oncyberSession: true,
        };
        stage = "preview-provider";
        if (parsed.data.action !== "balance") {
            if (
                !key?.trim() ||
                !(process.env.PRIVY_GAME_SESSION_KEY?.length >= 32)
            )
                return deny("preview-config");
            if (!hasGameLogin(req.cookies, account))
                return deny("preview-login");
        }
        if (parsed.data.action === "available") return res.json(app);
        if (parsed.data.action === "swapQuote") {
            const quote = await readSwapQuote(
                credentials,
                person,
                parsed.data.units
            );
            if (typeof quote === "number") return res.status(quote).end();
            return res.json(quote);
        }
        const { PrivyClient } = await import("./provider");
        const privy = new PrivyClient(credentials);
        if (parsed.data.action === "balance") {
            const units = await profileBalance(privy, person, app.appId);
            return res.json({ account, units });
        }
        if (parsed.data.action === "session") {
            if (parsed.data.appId !== app.appId) return res.status(403).end();
            // Check execution mode before the first login can create any
            // wallet. The actual JWT exchange verifies JWT configuration.
            const settings = await privy.apps().getSettings();
            if (settings.id !== app.appId) return deny("preview-config");
            if (
                settings.embedded_wallet_config?.mode !==
                "user-controlled-server-wallets-only"
            )
                return deny("preview-upgrade");
            const jwt = await gameSession(
                privy,
                app.appId,
                person,
                googleEmail,
                key
            );
            return res.json({ ...app, jwt });
        }
        stage = "preview-session";
        const verified = await privy
            .utils()
            .auth()
            .verifyAccessToken(parsed.data.token);
        stage = "preview-provider";
        const user = await privy.users()._get(verified.user_id);
        if (user.is_guest || user.frozen_at || user.id !== verified.user_id)
            return deny("preview-session");
        stage = "preview-verify";
        const sub = gameSubject(app.appId, account);
        const links = await tempoSigner(privy, person, user, sub);
        if (typeof links === "string") return deny(links);
        stage = "preview-signer";
        const result = deliveryFor(person, user.id, links, "tempo", sub);
        if (result.needs === "link") return deny("preview-verify");
        if (result.needs === "create")
            return res.json({ ...app, subject: user.id, needs: "create" });

        if (
            !result.walletId ||
            same(result.wallet, account) ||
            same(result.wallet, person.parent) ||
            same(result.wallet, RECIPIENT) ||
            same(result.wallet, OUSD)
        )
            return deny("preview-signer");
        return res.json({
            ...app,
            subject: user.id,
            needs: "ready",
            wallet: result.wallet,
            walletId: result.walletId,
        });
    } catch (error) {
        if (error?.message === "configuration") return deny("preview-config");
        if (error instanceof GameWalletConflict) return res.status(409).end();
        if (
            stage === "preview-provider" &&
            (error?.status === 401 || error?.status === 403)
        )
            return deny("preview-credentials");
        return deny(stage ?? "preview-verify");
    }
}
