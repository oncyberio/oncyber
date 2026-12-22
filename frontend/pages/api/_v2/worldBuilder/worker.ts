import { timingSafeEqual } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { dueJobs } from "@utils/worldBuilder/project";
import { runJob } from "@utils/worldBuilder/worker";

/** A scheduler can pick up queued or abandoned jobs after the tab closes. */
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method !== "GET" && req.method !== "POST")
        return res.status(405).end();
    const secret = process.env.CRON_SECRET;
    if (!secret) return res.status(503).end();
    const encoder = new TextEncoder();
    const token = encoder.encode(req.headers.authorization || "");
    const expected = encoder.encode(`Bearer ${secret}`);
    if (token.length !== expected.length || !timingSafeEqual(token, expected))
        return res.status(401).end();
    try {
        const jobs = await dueJobs();
        const results = await Promise.allSettled(jobs.map(runJob));
        if (results.some((result) => result.status === "rejected"))
            return res.status(503).end();
        return res.status(200).json({ found: jobs.length });
    } catch {
        return res.status(503).end();
    }
}

export const config = { maxDuration: 60 };
