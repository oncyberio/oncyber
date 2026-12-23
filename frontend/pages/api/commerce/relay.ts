import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { auth } from "@utils/middlewares/authMiddleware";
import { hasGameLogin } from "@utils/auth/gameLogin";
import {
    tempoEmbeddedEnabled,
    tempoOrigin,
} from "@features/games/commerce/mainnet/serverConfig";
import origins from "@features/games/commerce/mainnet/origins.json";
import { routeBody } from "@features/games/commerce/mainnet/relayRoutes";
import { withScreenDeadline } from "@features/games/commerce/mainnet/screen";

export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };
const request = z
    .object({
        owner: z.string().length(42),
        recipient: z.string().length(42),
        destination: z.literal(1),
        output: z.string().regex(/^[1-9]\d{0,16}$/),
    })
    .strict();

// A server credential may request a price for a signed-in player. It cannot
// sign, authorize a payment, choose a token, or forward arbitrary calldata.
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    const key = process.env.GAME_RELAY_API_KEY?.trim();
    const h = req.headers;
    if (
        !key ||
        !tempoEmbeddedEnabled(process.env) ||
        tempoOrigin(process.env) !== origins.preview ||
        h.host !== new URL(origins.preview).host ||
        h.origin !== origins.preview ||
        h["sec-fetch-site"] !== "same-origin" ||
        h["content-type"] !== "application/json" ||
        h["x-oc-relay"] !== "1" ||
        h.authorization ||
        req.method !== "POST" ||
        Object.keys(req.query).length
    )
        return res.status(404).end();
    let body;
    try {
        const fields = request.parse(req.body);
        body = routeBody({ ...fields, output: BigInt(fields.output) });
    } catch {
        return res.status(400).end();
    }
    try {
        const result = await withScreenDeadline(9000, async (signal) => {
            const id = await auth({
                headers: h,
                cookies: req.cookies,
                method: "POST",
                query: {},
            }).catch(() => null);
            if (
                typeof id !== "string" ||
                !id ||
                id.length > 128 ||
                id.includes("/") ||
                !hasGameLogin(req.cookies, id)
            )
                return { status: 401 };
            // Bound usage per signed-in account without recording either
            // address, the quote, or the amount in the usage counter.
            const { db } = await import("@utils/firebaseAdmin");
            const minute = Math.floor(Date.now() / 60000);
            const counter = db
                .collection("gameRelayUsage")
                .doc(id.toLowerCase());
            const granted = await db.runTransaction(async (tx) => {
                const row = (await tx.get(counter)).data();
                const count = row?.minute === minute ? row.count : 0;
                if (!Number.isSafeInteger(count) || count < 0 || count >= 12)
                    return false;
                tx.set(counter, { minute, count: count + 1 });
                return true;
            });
            if (!granted) return { status: 429 };
            if (signal.aborted) throw Error("expired");
            const reply = await fetch("https://api.relay.link/quote/v3", {
                signal,
                method: "POST",
                redirect: "error",
                cache: "no-store",
                headers: {
                    "Content-Type": "application/json",
                    "x-api-key": key,
                },
                body: JSON.stringify(body),
            });
            if (!reply.ok) return { status: reply.status === 429 ? 429 : 422 };
            return { status: 200, data: await reply.json() };
        });
        if (result.status !== 200) return res.status(result.status).end();
        return res.status(200).json(result.data);
    } catch {
        return res.status(503).end();
    }
}
