import { z } from "zod";
import { proc, NoApi } from "@utils/rpc/server";
import { gamesPreviewEnabled } from "@features/games/catalog";
import { mayLiveEdit } from "@features/games/live/liveGames";
import { liveEditingAllowed } from "@features/games/live/gameLive";
import {
    LIVE_TOKEN_MS,
    liveDraftUrl,
    liveToken,
} from "@features/games/live/liveToken";
import { pullLiveDraft } from "@utils/firestore/gameLive";

// Allow time to open the page after a push. An explicit ?live visit or a
// CLI status check can still retrieve the owner's last draft at any age.
const AUTO_DRAFT_MAX_AGE_MS = 5 * 60_000;

/**
 * The signed-in account's newest draft of a game (docs/games/live.md): its
 * version, what changed (note, files) and how the open page's swap went
 * (status), and when it is newer than `after`, the address its frame loads
 * it from. The open live page asks for the address; the command that
 * pushed asks for the status. Automatic discovery only sees recent pushes.
 */
export const pull = proc({
    auth: true,

    schema: z.object({
        game: z.string().min(1).max(63),
        after: z.number().int().min(0),
        auto: z.boolean().optional(),
    }),

    async handler({ game, after, auto }) {
        if (!this.userId) throw new Error("Unauthorized");
        if (!liveEditingAllowed() || !gamesPreviewEnabled())
            throw new Error("Live editing is not on for this site");
        if (!(await mayLiveEdit(game, this.userId)))
            throw new Error("Unknown game");
        const draft = await pullLiveDraft(game, this.userId, after);
        if (!draft) return null;
        const now = Date.now();
        if (
            auto &&
            (!Number.isSafeInteger(draft.at) ||
                draft.at > now ||
                now - draft.at > AUTO_DRAFT_MAX_AGE_MS)
        )
            return null;
        const { code, ...about } = draft;
        if (!code) return about;
        const { version } = draft;
        const token = liveToken(
            {
                game,
                user: this.userId,
                version,
                expires: now + LIVE_TOKEN_MS,
            },
            process.env.SECRET_JWT_KEY ?? ""
        );
        return { ...about, url: liveDraftUrl(game, token) };
    },
});

export default NoApi;
