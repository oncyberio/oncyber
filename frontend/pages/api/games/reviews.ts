import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { HOME_GAME_IDS } from "@features/landing-carousel/console/catalog";
import { COMMENT_MAX, REVIEW_MAX } from "@features/games/reviews/types";
import {
    readRatings,
    readReviews,
    reviewer,
    writeReview,
} from "@features/games/reviews/store";
import {
    ApiHttpError,
    checkSameOrigin,
    requireAccount,
} from "@utils/apiAccount";

export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };

const reviewId = z.string().regex(/^\d{13}-[a-f0-9]{20}$/);
const text = (max: number) =>
    z
        .string()
        .max(max)
        .trim()
        .refine((body) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body));
const action = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("save"),
        stars: z.number().int().min(1).max(5),
        body: text(REVIEW_MAX).default(""),
    }),
    z.strictObject({ action: z.literal("delete") }),
    z.strictObject({
        action: z.literal("helpful"),
        reviewId,
        value: z.boolean(),
    }),
    z.strictObject({
        action: z.literal("comment"),
        reviewId,
        body: text(COMMENT_MAX).refine((body) => /[^\s\p{Cf}]/u.test(body)),
    }),
    z.strictObject({
        action: z.literal("removeComment"),
        reviewId,
        commentId: z.string().regex(/^[a-f0-9]{20}$/),
    }),
]);
const game = z.enum(HOME_GAME_IDS);
const page = z.union([
    z.strictObject({
        game,
        sort: z.literal("recent").default("recent"),
        cursor: reviewId.optional(),
    }),
    z.strictObject({
        game,
        sort: z.literal("helpful"),
        cursor: z
            .string()
            .regex(/^\d{1,9}:\d{13}-[a-f0-9]{20}$/)
            .optional(),
    }),
]);

async function visitor(req: NextApiRequest) {
    try {
        const { account } = await requireAccount(req);
        return reviewer(account);
    } catch (error) {
        if (error instanceof ApiHttpError && [401, 403].includes(error.status))
            return null;
        throw error;
    }
}

/** Home has a fixed public shelf, including games playable by link. Only
 * those game ids may select a Firestore document. Never scan the registry. */
export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method !== "GET" && req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        return res.status(405).end();
    }
    if (!gamesPreviewEnabled()) return res.status(404).end();
    try {
        if (req.method === "GET" && !Object.keys(req.query).length) {
            const ratings = await readRatings(HOME_GAME_IDS);
            return res.status(200).json({ ratings });
        }
        if (!game.safeParse(req.query.game).success)
            return res.status(404).json({ error: "Unknown game." });
        if (req.method === "GET") {
            const input = page.safeParse(req.query);
            if (!input.success)
                return res.status(400).json({ error: "Invalid reviews page." });
            const { game, sort, cursor } = input.data;
            const viewer = await visitor(req);
            const result = await readReviews(game, viewer?.key, sort, cursor);
            return res.status(200).json(result);
        }

        checkSameOrigin(req);
        if (
            req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
            "application/json"
        )
            return res.status(415).json({ error: "Expected JSON." });
        const target = z.strictObject({ game }).safeParse(req.query);
        const input = action.safeParse(req.body);
        if (!target.success || !input.success)
            return res.status(400).json({ error: "Invalid review request." });
        const writer = await visitor(req);
        if (!writer)
            return res.status(401).json({ error: "Sign in to post or vote." });
        const result = await writeReview(target.data.game, writer, input.data);
        return res.status(200).json(result);
    } catch (error) {
        if (error instanceof ApiHttpError)
            return res.status(error.status).json(error.body);
        return res
            .status(503)
            .json({ error: "Reviews are unavailable. Please try again." });
    }
}
