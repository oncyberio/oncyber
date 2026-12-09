import { gamesPreviewEnabled } from "../gamesPreview";
import { pickedGameId, type StaffPickGame } from "../interface/staffPickCards";
import { loadRegisteredGame } from "./publishedGamesServer";

/**
 * The published games among the staff picks, in pick order: what the
 * landing's staff feed shows before the picked spaces. None while games
 * are hidden, and none that is taken down.
 */
export async function staffPickedGames(
    picks: string[],
    load = loadRegisteredGame
): Promise<StaffPickGame[]> {
    if (!gamesPreviewEnabled()) return [];
    const ids = picks.map(pickedGameId).filter(Boolean) as string[];
    const found = await Promise.all(
        ids.map((id) => load(id).catch(() => null))
    );
    return found
        .filter((loaded) => !!loaded)
        .map(({ game }) => ({
            id: game.id,
            title: game.title,
            tagline: game.tagline,
            description: game.description,
            thumbnail: game.thumbnail,
            players: game.players,
            tags: game.tags,
        }));
}
