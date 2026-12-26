import { z } from "zod";
import { proc, NoApi } from "@utils/rpc/server";
import { publicGames } from "@features/games/publish/searchGames";
import type { StaffPickGame } from "@features/games/interface/staffPickCards";

/** The list changes when someone publishes: a minute old is fresh. */
const KEPT_MS = 60_000;
let kept: { at: number; games: Promise<StaffPickGame[]> } | null = null;

async function read() {
    const [{ loadRegisteredGame }, { linkedGameIds }, { readStaffPickIds }] =
        await Promise.all([
            import("@features/games/publish/publishedGamesServer"),
            import("@features/games/gameSlugServer"),
            import("@utils/staffPicks"),
        ]);
    return publicGames({
        linked: () => linkedGameIds(),
        picks: () => readStaffPickIds(),
        load: (id) => loadRegisteredGame(id),
    });
}

/**
 * The published games anyone may be offered, staff picks first: the same
 * public list world search uses, for "Next game" on a game's page. No
 * draft is ever in it.
 */
export const discover = proc({
    schema: z.object({}),

    async handler() {
        const now = Date.now();
        if (!kept || now - kept.at > KEPT_MS) {
            const own = (kept = { at: now, games: read() });
            // Neither a failure nor an answer cut short is kept.
            const forget = () => {
                if (kept === own) kept = null;
            };
            own.games.then((games) => games.length || forget(), forget);
        }
        return { games: await kept.games };
    },
});

/**
 * Not found, All apis are accessible from index file
 */
export default NoApi;
