import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "@utils/middlewares/authMiddleware";
import { trialConfig } from "@features/games/commerce/moments/sepolia/serverConfig";
import {
    requestSchema,
    serve,
} from "@features/games/commerce/moments/sepolia/service";
import {
    principal,
    deliveryFor,
} from "@features/games/commerce/moments/sepolia/identity";

// Coalesce preflights across concurrent signed-in players on this worker.
// Never cache identity, issuer signatures or user payment quotes.
let ready: { key: string; until: number; promise: Promise<void> } | undefined;
function preflight(key: string, check: () => Promise<void>) {
    if (ready?.key === key && ready.until > Date.now()) return ready.promise;
    const promise = check();
    ready = { key, until: Date.now() + 15000, promise };
    promise.catch(() => {
        if (ready?.promise === promise) ready = undefined;
    });
    return promise;
}

export default async function moments(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    const cfg = trialConfig(process.env, req.headers.origin);
    if (
        !cfg ||
        req.headers.host !== new URL(cfg.origin).host ||
        req.method !== "POST" ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-oc-moment"] !== "1" ||
        Object.keys(req.query).length ||
        req.headers.authorization
    )
        return res.status(404).end();
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).end();
    if (
        parsed.data.action === "game-wallet" &&
        process.env.PRIVY_GAME_WALLET !== "moderato"
    )
        return res.status(404).end();
    try {
        // Do not allow the Privy token in the JSON body to become the Oncyber session.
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
        const { db, auth: firebase } = await import("@utils/firebaseAdmin");
        async function identify() {
            const doc = await db.collection("users").doc(account).get();
            if (!doc.exists) throw Error("Missing account");
            const data = doc.data()!;
            if (data.type !== "web2") return principal(account, data, []);
            const google = await firebase().getUser(account);
            if (google.disabled) throw Error("Disabled");
            const links = await doc.ref
                .collection("linkedAccounts")
                .limit(65)
                .get();
            if (links.size > 64) throw Error("Too many links");
            return principal(
                account,
                data,
                links.docs.map((l) => ({ id: l.id, data: l.data() })),
                google.providerData.find((p) => p.providerId === "google.com")
                    ?.uid
            );
        }
        const { chain } = await import(
            "@features/games/commerce/moments/sepolia/chain"
        );
        const network = chain(cfg);
        if (parsed.data.action === "available") {
            const person = await identify();
            await preflight(
                [
                    cfg.contract,
                    cfg.codeHash,
                    cfg.issuer,
                    cfg.policy,
                    cfg.issuerId,
                ].join("/"),
                network.ready
            );
            return res.json({
                appId: cfg.appId,
                issuer: cfg.issuer,
                account,
                method: person.method,
                contract: cfg.contract,
            });
        }
        const { PrivyClient } = await import(
            "@features/games/commerce/moments/sepolia/provider"
        );
        const { ledger } = await import(
            "@features/games/commerce/moments/sepolia/store"
        );
        const privy = new PrivyClient({
            appId: cfg.appId,
            appSecret: cfg.appSecret,
        });
        const result = await serve(
            {
                contract: cfg.contract,
                account,
                store: ledger(db, account),
                async funding(person, amount) {
                    const { claimStore } = await import("./starter");
                    return network.funding(claimStore(db), person, amount);
                },
                async verify(token) {
                    const verified = await privy
                        .utils()
                        .auth()
                        .verifyAccessToken(token);
                    const user = await privy.users()._get(verified.user_id);
                    if (
                        user.is_guest ||
                        user.frozen_at ||
                        user.id !== verified.user_id
                    )
                        throw Error("Invalid user");
                    return {
                        subject: user.id,
                        delivery: deliveryFor(
                            await identify(),
                            user.id,
                            user.linked_accounts
                        ),
                    };
                },
                async publish(png, offer) {
                    const { publishPrint, pinFile } = await import(
                        "@features/games/commerce/moments/sepolia/media"
                    );
                    return publishPrint(png, offer, (data, type, name) =>
                        pinFile(cfg.pin, data, type, name)
                    );
                },
                quote: network.quote,
                authorize: network.authorize,
                estimate: network.estimate,
                receipt: network.receipt,
            },
            parsed.data
        );
        // The payout target is the server-attested embedded wallet only.
        // Linking is explicit and does not switch on incoming transfers.
        if (parsed.data.action === "game-wallet" && parsed.data.registerTips) {
            if (
                process.env.GAME_TEMPO_TIPS !== "moderato" ||
                process.env.GAME_SOCIAL_COMMERCE !== "sandbox" ||
                !("wallet" in result) ||
                !result.wallet ||
                result.wallet.toLowerCase() === account.toLowerCase()
            )
                return res.status(403).end();
            const { tipKey } = await import("../../social/tipKey");
            await db
                .collection("gameSandboxLedger")
                .doc(tipKey(account))
                .set({ address: result.wallet, at: Date.now() });
        }
        return res.json(result);
    } catch {
        // No third-party exception text, wallet details or tokens in responses or logs.
        return res.status(403).json({ error: "Moment unavailable" });
    }
}
