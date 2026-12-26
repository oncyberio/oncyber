import { z } from "zod";
import { proc, NoApi } from "@utils/rpc/server";
import { publicGames } from "@features/games/publish/searchGames";
import { readHomeGames } from "@features/games/publish/homeGamesServer";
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
    // A featured game can also be a staff pick. Read each release once,
    // keeping the order of the public list and Home's cover when available.
    const reads = new Map<string, ReturnType<typeof loadRegisteredGame>>();
    const load = (id: string) => {
        if (!reads.has(id)) reads.set(id, loadRegisteredGame(id));
        return reads.get(id);
    };
    const [listed, home] = await Promise.all([
        publicGames({
            linked: () => linkedGameIds(),
            picks: () => readStaffPickIds(),
            load,
        }),
        readHomeGames(load),
    ]);
    return Array.from(
        new Map([...listed, ...home].map((game) => [game.id, game])).values()
    );
}

/**
 * Public games to recommend after a match. Include the featured releases
 * on Home even when they have no short address or staff pick.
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
