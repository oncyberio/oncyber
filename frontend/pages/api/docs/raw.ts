import type { NextApiRequest, NextApiResponse } from "next";
import { allDocs } from "@features/docs/content";

/** Served at /docs.md and /docs/<page>.md. */
export default function handler(req: NextApiRequest, res: NextApiResponse) {
    const slug = typeof req.query.slug === "string" ? req.query.slug : "";
    const doc = allDocs().find((entry) => entry.slug === slug);
    if (!doc) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.status(404).send(
            "Not found. Every doc is listed, as Markdown, at /llms.txt."
        );
        return;
    }
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    // Agents fetch these often: the CDN keeps them, as it does /llms.txt.
    res.setHeader(
        "Cache-Control",
        "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
    );
    res.status(200).send(doc.body);
}
