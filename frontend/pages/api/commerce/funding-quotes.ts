import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "@utils/middlewares/authMiddleware";
import { hasGameLogin } from "@utils/auth/gameLogin";
import { tipKey } from "@features/games/commerce/social/tipKey";
import {
    tempoOrigin,
    tempoPrivyApp,
} from "@features/games/commerce/mainnet/serverConfig";
import { ORIGIN } from "@features/games/commerce/mainnet/terms";
import {
    fundingRequest,
    readFundingQuotes,
} from "@features/games/commerce/mainnet/fundingQuoteServer";

export const config = { api: { bodyParser: { sizeLimit: "2kb" } } };

// Count whole batches as well as individual routes. An unsuccessful call
// still uses provider quota. Keep only opaque identifiers for one minute.
const counts = new Map<string, { batches: number; routes: number }>();
let minute: number;
function reserve(id: string, n: number) {
    const now = Math.floor(Date.now() / 60000);
    if (minute !== now) {
        minute = now;
        counts.clear();
    }
    const used = counts.get(id) ?? { batches: 0, routes: 0 };
    if (
        used.batches >= 20 ||
        used.routes + n > 112 ||
        (!used.batches && counts.size >= 1024)
    )
        return false;
    counts.set(id, { batches: used.batches + 1, routes: used.routes + n });
    return true;
}

// Read-only estimates. Neither the game nor the provider supplies a
// transaction, wallet permission, contract, pricing URL or signing payload.
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    const h = req.headers;
    const env = process.env;
    if (
        tempoOrigin(env) !== ORIGIN ||
        !tempoPrivyApp(env) ||
        env.GAMES_PREVIEW === "0" ||
        env.LUNA_SHARED_BUILD === "0" ||
        req.method !== "POST" ||
        h.host !== new URL(ORIGIN).host ||
        h.origin !== ORIGIN ||
        h["sec-fetch-site"] !== "same-origin" ||
        h["content-type"] !== "application/json" ||
        h["x-oc-funding"] !== "1" ||
        h.authorization !== undefined ||
        Object.keys(req.query).length
    )
        return res.status(404).end();

    const parsed = fundingRequest.safeParse(req.body);
    if (!parsed.success) return res.status(400).end();
    const account = await auth({
        headers: h,
        cookies: req.cookies,
        method: "POST",
        query: {},
    }).catch(() => null);
    if (
        !account ||
        typeof account !== "string" ||
        account.length > 128 ||
        account.includes("/") ||
        !hasGameLogin(req.cookies, account)
    )
        return res.status(403).end();
    if (!reserve(tipKey(account), parsed.data.routes.length))
        return res.status(429).end();

    const controller = new AbortController();
    const stop = () => controller.abort();
    res.once("close", stop);
    try {
        const quotes = await readFundingQuotes(parsed.data, controller.signal);
        if (!controller.signal.aborted) return res.status(200).json({ quotes });
    } catch {
        if (!controller.signal.aborted) return res.status(503).end();
    } finally {
        res.off("close", stop);
    }
}
