import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { auth } from "@utils/middlewares/authMiddleware";
import { isSiteAdmin } from "@utils/siteAdmins";
import { ORIGIN, RECIPIENT, OUSD, address, same } from "../../mainnet/terms";
import type { EmbeddedApp, EmbeddedIdentity } from "../../mainnet/embedded";
import type { PreviewIssue } from "../../mainnet/previewIssues";
import { tempoPrivyApp } from "../../mainnet/serverConfig";
import { GameWalletConflict, gameSession, gameSubject } from "./oncyberSession";
import {
    principal,
    deliveryFor,
    embeddedLink,
    previewWalletLinks,
} from "./identity";

// Temporary, explicit SIWE pilot on dev-commerce only. Pin the tester
// independently of any change to an ENS name or a merchant payout address.
const previewTester = "0x76DB02500F7631d57BC2DcDCa9d4cf782b99E119";
const previewLogin = z.literal(true).optional();
const request = z.union([
    z.strictObject({ action: z.literal("available"), previewLogin }),
    z.strictObject({
        action: z.literal("session"),
        account: z.string().min(1).max(128),
        appId: z.string().min(1).max(128),
    }),
    z.strictObject({
        action: z.literal("verify"),
        token: z.string().min(16).max(8192),
        previewLogin,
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

// This endpoint attests the active user and signer only. It cannot create a
// wallet, handle a game message, hold a user signing key or send a payment.
export default async function embedded(
    req: NextApiRequest,
    res: NextApiResponse<
        | EmbeddedApp
        | EmbeddedIdentity
        | (EmbeddedApp & { jwt: string })
        | { issue: PreviewIssue }
    >
) {
    res.setHeader("Cache-Control", "private, no-store");
    const credentials = tempoPrivyApp(process.env);
    if (
        !credentials ||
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
    // Detailed errors are restricted to an authenticated pilot request.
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
            account.length > 128
        )
            return res.status(403).end();
        const { person, googleEmail } = await identify(account);
        // The request selects a mode, never a user. Only the authenticated
        // primary wallet can request it, including every signer recheck.
        const interactive =
            parsed.data.action !== "session" && parsed.data.previewLogin;
        if (
            interactive &&
            (process.env.PRIVY_GAME_PREVIEW_LOGIN === "off" ||
                person.method !== "wallet" ||
                !same(account, previewTester) ||
                !isSiteAdmin(account))
        )
            return res.status(403).end();
        const key = interactive
            ? undefined
            : process.env.PRIVY_GAME_JWT_PRIVATE_KEY;
        const app: EmbeddedApp = {
            appId: credentials.appId,
            account,
            method: person.method,
            ...(interactive ? { previewLogin: true as const } : {}),
            ...(key ? { oncyberSession: true } : {}),
        };
        if (parsed.data.action === "available") return res.json(app);

        if (interactive) stage = "preview-provider";
        const { PrivyClient } = await import("./provider");
        const privy = new PrivyClient(credentials);
        if (parsed.data.action === "session") {
            if (
                !key ||
                parsed.data.appId !== app.appId ||
                parsed.data.account !== account
            )
                return res.status(403).end();
            const jwt = await gameSession(
                privy,
                app.appId,
                person,
                googleEmail,
                key
            );
            return res.json({ ...app, jwt });
        }
        if (interactive) stage = "preview-session";
        const verified = await privy
            .utils()
            .auth()
            .verifyAccessToken(parsed.data.token);
        if (interactive) stage = "preview-provider";
        const user = await privy.users()._get(verified.user_id);
        if (user.is_guest || user.frozen_at || user.id !== verified.user_id)
            return deny("preview-session");
        if (interactive) stage = "preview-verify";
        const pilotWallets = interactive
            ? previewWalletLinks(user.linked_accounts)
            : undefined;
        if (pilotWallets) {
            // A prior JWT binding must also agree. Never substitute it for
            // the verified external wallet required by deliveryFor below.
            const links = user.linked_accounts.filter(
                (l) => l.type === "custom_auth"
            );
            if (
                links.length &&
                (links.length !== 1 ||
                    !(links[0].verified_at > 0) ||
                    links[0].custom_user_id !== gameSubject(app.appId, account))
            )
                return res.status(409).end();
            // A wallet can be visible before its verification data has
            // propagated. It must never be mistaken for an absent wallet.
            if (
                pilotWallets.some(
                    (l) =>
                        embeddedLink(l) &&
                        (!(l.verified_at > 0) ||
                            (!l.id && l.recovery_method === "privy-v2"))
                )
            )
                return deny("preview-sync");
            stage = "preview-signer";
        }
        const result = deliveryFor(
            person,
            user.id,
            pilotWallets ?? user.linked_accounts,
            "tempo",
            key ? gameSubject(app.appId, account) : undefined
        );
        if (result.needs === "link") {
            const external = (pilotWallets ?? []).filter(
                (l) => !embeddedLink(l)
            );
            const mismatch =
                !external.some((l) => same(l.address, account)) &&
                external.some(
                    (l) =>
                        l.verified_at > 0 &&
                        l.wallet_client === "unknown" &&
                        address(l.address)
                );
            return deny(mismatch ? "preview-mismatch" : "preview-proof");
        }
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
        if (error instanceof GameWalletConflict) return res.status(409).end();
        if (
            stage === "preview-provider" &&
            (error?.status === 401 || error?.status === 403)
        )
            return deny("preview-credentials");
        return deny(stage ?? "preview-verify");
    }
}
