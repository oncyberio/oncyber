import type { NextApiRequest, NextApiResponse } from "next";
import { liveMarkets } from "./feed";
import { tradingAccess } from "./regions";

const header = (req: NextApiRequest, name: string) => {
    const v = req.headers[name];
    return Array.isArray(v) ? v[0] : v ?? null;
};

/**
 * GET /api/polymarket/markets: the plaza's markets and whether this visitor
 * may place orders where they are (from Vercel's location headers).
 */
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ error: "method" });
    }
    const access = tradingAccess(
        header(req, "x-vercel-ip-country"),
        header(req, "x-vercel-ip-country-region")
    );
    try {
        const markets = await liveMarkets();
        res.setHeader("Cache-Control", "private, max-age=15");
        return res.status(200).json({ markets, access });
    } catch {
        return res.status(502).json({ error: "polymarket", access });
    }
}
