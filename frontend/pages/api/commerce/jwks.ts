import type { NextApiRequest, NextApiResponse } from "next";
import {
    tempoOrigin,
    tempoPrivyApp,
} from "@features/games/commerce/mainnet/serverConfig";
import { ORIGIN } from "@features/games/commerce/mainnet/terms";
import { gameVerificationKey } from "@features/games/commerce/moments/sepolia/oncyberSession";

// Public key discovery for Privy's JWT integration. Never accept a key,
// account, algorithm or token from the caller. No session is issued here.
export default function jwks(req: NextApiRequest, res: NextApiResponse) {
    res.setHeader("Cache-Control", "no-store");
    if (
        !["GET", "HEAD"].includes(req.method) ||
        tempoOrigin(process.env) !== ORIGIN ||
        !tempoPrivyApp(process.env) ||
        req.headers.host !== new URL(ORIGIN).host ||
        Object.keys(req.query).length
    )
        return res.status(404).end();
    let key: ReturnType<typeof gameVerificationKey>;
    try {
        key = gameVerificationKey(process.env.PRIVY_GAME_JWT_PRIVATE_KEY);
    } catch {
        return res.status(503).end();
    }
    res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
    res.setHeader("Content-Type", "application/json");
    if (req.method === "HEAD") return res.status(200).end();
    return res.status(200).json({ keys: [key] });
}
