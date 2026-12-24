import { createHmac, timingSafeEqual } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { hasGameLogin } from "@utils/auth/gameLogin";
import { auth } from "@utils/middlewares/authMiddleware";
import { canonicalAccount } from "@features/games/commerce/social/tipKey";
import origins from "@features/games/commerce/mainnet/origins.json";
import {
    tempoOrigin,
    tempoPrivyApp,
} from "@features/games/commerce/mainnet/serverConfig";
import {
    CHAIN,
    MAX_DRINK_FEE,
    ORIGIN,
    OUSD,
    PRICE,
    RECIPIENT,
} from "@features/games/commerce/mainnet/terms";

export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const request = z.strictObject({
    account: z
        .string()
        .min(1)
        .max(128)
        .refine(
            (id) =>
                id === id.trim() &&
                !id.includes("/") &&
                !/^(guest(-.*)?|anonymous|null|undefined)$/i.test(id)
        ),
    device: digest,
    previous: digest.nullable(),
    next: digest.nullable(),
});

// This is a compare-and-swap guard against stale local checkpoints. Only
// the host checkout can validate the contents, and only the wallet signs.
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    const env = process.env;
    const app = tempoPrivyApp(env);
    const key = env.PRIVY_GAME_SESSION_KEY;
    const h = req.headers;
    if (
        ORIGIN !== origins.preview ||
        tempoOrigin(env) !== ORIGIN ||
        (env.VERCEL_TARGET_ENV && env.VERCEL_TARGET_ENV !== "preview") ||
        env.GAMES_PREVIEW === "0" ||
        env.LUNA_SHARED_BUILD === "0" ||
        !app ||
        !env.PRIVY_GAME_JWT_PRIVATE_KEY?.trim() ||
        !key ||
        key.trim().length < 32 ||
        req.method !== "POST" ||
        h.origin !== ORIGIN ||
        h.host !== new URL(ORIGIN).host ||
        h["sec-fetch-site"] !== "same-origin" ||
        h["content-type"] !== "application/json" ||
        h["x-oc-luna-allowance"] !== "1" ||
        h.authorization !== undefined ||
        Object.keys(req.query).length
    )
        return res.status(404).end();
    const parsed = request.safeParse(req.body);
    if (!parsed.success) return res.status(400).end();
    const { device, previous, next } = parsed.data;
    const account = await auth({
        headers: h,
        cookies: req.cookies,
        method: "POST",
        query: {},
    }).catch(() => null);
    if (account !== parsed.data.account || !hasGameLogin(req.cookies, account))
        return res.status(403).end();

    // Separate the document ID, state commitment and login proofs even
    // though they use the same server key. The client digest includes the
    // exact payment terms and a fresh nonce for every state transition.
    const scope = [
        "luna-luna-1987/allowance/v1",
        ORIGIN,
        app.appId,
        "birds-v1",
        CHAIN,
        OUSD,
        RECIPIENT,
        PRICE.toString(),
        MAX_DRINK_FEE.toString(),
        canonicalAccount(account),
        device,
    ];
    const mac = (...parts: string[]) =>
        createHmac("sha256", key)
            .update(JSON.stringify([...scope, ...parts]))
            .digest("hex");
    try {
        const { db } = await import("@utils/firebaseAdmin");
        // Requires the server-only rules for the commerce ledger. Keep
        // these commitments separate from all sandbox balances and orders.
        const ref = db
            .collection("gameSandboxLedger")
            .doc("luna_allowance_" + mac("device"));
        const matched = await db.runTransaction(async (tx) => {
            const snapshot = await tx.get(ref);
            if (previous === null) {
                if (snapshot.exists !== false) return false;
            } else {
                const stored = digest.safeParse(snapshot.data()?.commitment);
                const encoder = new TextEncoder();
                if (
                    !stored.success ||
                    !timingSafeEqual(
                        encoder.encode(stored.data),
                        encoder.encode(mac("state", previous))
                    )
                )
                    return false;
            }
            if (previous === next) return true;
            if (next === null) tx.delete(ref);
            else tx.set(ref, { commitment: mac("state", next) });
            return true;
        });
        return res.status(matched ? 204 : 409).end();
    } catch {
        return res.status(503).end();
    }
}
