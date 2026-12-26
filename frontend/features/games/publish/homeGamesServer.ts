import { HOME_GAME_IDS } from "@features/landing-carousel/console/catalog";
import { gamesPreviewEnabled } from "../gamesPreview";
import { GAME_SEARCH_WAIT_MS, publicGameEntry } from "./searchGames";

type Load = typeof import("./publishedGamesServer").loadRegisteredGame;

/** The public releases featured on Home, also offered after a match. */
export async function readHomeGames(load?: Load) {
    if (!gamesPreviewEnabled()) return [];
    const read =
        load ?? (await import("./publishedGamesServer")).loadRegisteredGame;
    // A slow or unpublished title shouldn't hide its neighbours.
    const games = await Promise.all(
        HOME_GAME_IDS.map(async (id) => {
            let timer: ReturnType<typeof setTimeout>;
            const found = await Promise.race([
                read(id).catch(() => null),
                new Promise<null>((resolve) => {
                    timer = setTimeout(
                        () => resolve(null),
                        GAME_SEARCH_WAIT_MS
                    );
                }),
            ]).finally(() => clearTimeout(timer));
            if (!found || !(found.game.house || found.game.slug)) return null;
            const entry = publicGameEntry(found.game);
            // Both games ship their hand-made cover inside the release.
            // The publisher's thumbnail field only tracks the optional
            // generated thumbnail.jpg. Follow the active revision on rollback.
            const release = found.frame?.release;
            if (
                !entry.thumbnail &&
                (id === "hotfoot" || id === "hoop3000") &&
                release &&
                /^[a-f0-9]{16}$/.test(release)
            ) {
                entry.thumbnail = `/api/games/releases/${id}/${release}/card.jpg`;
            }
            return entry;
        })
    );
    return games.filter(Boolean);
}
