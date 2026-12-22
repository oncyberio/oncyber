import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { auth } from "@utils/middlewares/authMiddleware";
import { canonicalAccount } from "@features/games/commerce/social/tipKey";
import { ORIGIN } from "@features/games/commerce/mainnet/terms";
import {
    decisions,
    withScreenDeadline,
} from "@features/games/commerce/mainnet/screen";

export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };

const signals = z
    .object({
        action: z.enum(["cashout", "sweep", "allowance"]),
        large: z.boolean(),
        newDestination: z.boolean(),
        highFee: z.boolean(),
        largeShare: z.boolean(),
        missingQuote: z.boolean(),
    })
    .strict();
const verdict = z.object({ decision: z.enum(decisions) }).strict();

function trusted(req: NextApiRequest) {
    const h = req.headers;
    return (
        process.env.VERCEL === "1" &&
        process.env.VERCEL_ENV === "preview" &&
        process.env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
        process.env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
        process.env.VERCEL_GIT_COMMIT_REF === "dev-commerce" &&
        !process.env.VERCEL_GIT_PULL_REQUEST_ID &&
        process.env.GAME_TEMPO_MAINNET !== "off" &&
        h.origin === ORIGIN &&
        h.host === new URL(ORIGIN).host &&
        req.method === "POST" &&
        h["sec-fetch-site"] === "same-origin" &&
        h["content-type"] === "application/json" &&
        h["x-oc-screen"] === "1" &&
        !h.authorization &&
        !Object.keys(req.query).length
    );
}

// Match the townsfolk usage ledger. Reserve before dispatch and count
// failures too, so racing calls or retries cannot multiply the daily cost.
async function reserve(userId: string) {
    const { db } = await import("@utils/firebaseAdmin");
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const feature = "tempo-screen";
    const ref = db
        .collection("aiUsageDaily")
        .doc(`${userId}_${feature}_${day}`);
    return db.runTransaction(async (tx) => {
        const snapshot = await tx.get(ref);
        const used = snapshot.exists ? snapshot.data()?.requests : 0;
        if (!Number.isSafeInteger(used) || used < 0 || used >= 20) return false;
        tx.set(
            ref,
            { userId, day, feature, requests: used + 1 },
            { merge: true }
        );
        return true;
    });
}

async function classify(
    facts: z.infer<typeof signals>,
    key: string,
    signal: AbortSignal
) {
    const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + key,
        },
        body: JSON.stringify({
            model: "gpt-4.1-mini",
            store: false,
            max_output_tokens: 32,
            instructions:
                "Assess risk for a Tempo wallet transfer. The only inputs are categorical signals. Large means 100 OUSD or more, largeShare means at least half the available balance and highFee means at least 10%. Return standard for routine use, review when the user should check the transfer, block for severe combined risks. A sweep is automated. An allowance is limited to 10 cents for one game. You cannot authorize transactions.",
            input: JSON.stringify(facts),
            text: {
                format: {
                    type: "json_schema",
                    name: "risk",
                    strict: true,
                    schema: {
                        type: "object",
                        additionalProperties: false,
                        required: ["decision"],
                        properties: {
                            decision: { type: "string", enum: decisions },
                        },
                    },
                },
            },
        }),
    });
    if (!response.ok) throw Error("Provider unavailable");
    const data = await response.json();
    const item = data?.output?.[0],
        content = item?.content?.[0];
    if (
        data?.status !== "completed" ||
        data.output?.length !== 1 ||
        item?.type !== "message" ||
        item.role !== "assistant" ||
        item.status !== "completed" ||
        item.content?.length !== 1 ||
        content?.type !== "output_text" ||
        typeof content.text !== "string"
    )
        throw Error("Incomplete screening");
    return verdict.parse(JSON.parse(content.text)).decision;
}

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    if (!trusted(req)) return res.status(404).end();
    const input = signals.safeParse(req.body);
    if (!input.success) return res.status(400).end();
    const key = process.env.GAME_TEMPO_SCREEN_KEY?.trim();
    if (!key) return res.status(200).json({ source: "rules" });
    const id = await auth({
        headers: req.headers,
        cookies: req.cookies,
        method: "POST",
        query: {},
    }).catch(() => null);
    if (typeof id !== "string" || !id || id.includes("/") || id.length > 128)
        return res.status(401).end();
    try {
        const decision = await withScreenDeadline(3000, async (signal) => {
            if (!(await reserve(canonicalAccount(id)))) return null;
            if (signal.aborted) throw Error("Expired screening");
            return classify(input.data, key, signal);
        });
        if (!decision) return res.status(429).end();
        return res.status(200).json({ source: "ai", decision });
    } catch {
        return res.status(503).end();
    }
}
