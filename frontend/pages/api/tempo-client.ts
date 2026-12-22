import type { NextApiRequest, NextApiResponse } from "next";
import { checkoutOrigin } from "@utils/worldBuilder/checkoutConfig";

// Explicit public client, following dev-commerce's tempo-client.json.
// Never derive a callback from a forwarded request header.
export default function tempoClient(req: NextApiRequest, res: NextApiResponse) {
    const origin = checkoutOrigin();
    if (!origin || new URL(origin).host !== req.headers.host)
        return res.status(404).end();
    if (req.method !== "GET" && req.method !== "HEAD")
        return res.status(405).end();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
        client_id: origin + "/tempo-client.json",
        client_name: "Oncyber",
        redirect_uris: [origin + "/"],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
    });
}
