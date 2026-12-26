import type { GetServerSideProps } from "next";
import { landingServerSideProps } from "@utils/serverside/landingServerSideProps";
import { measureSsrStage, withSsrTiming } from "@utils/serverside/ssrTiming";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import {
    GAME_SEARCH_WAIT_MS,
    publicGameEntry,
} from "@features/games/publish/searchGames";
import { staffPickGameCards } from "@features/games/interface/staffPickCards";
import {
    gameShelf,
    HOME_GAME_IDS,
    homeQuery,
} from "@features/landing-carousel/console/catalog";
import type { LandingPageProps } from "@features/landing-carousel/types";

export { default } from "./landing-carousel";

async function readHomeGames() {
    if (!gamesPreviewEnabled()) return [];
    const { loadRegisteredGame } = await import(
        "@features/games/publish/publishedGamesServer"
    );
    // Only read the featured releases. A slow or unpublished title shouldn't
    // hide its neighbours. Public staff picks are also in the initial feed.
    const games = await Promise.all(
        HOME_GAME_IDS.map(async (id) => {
            let timer: ReturnType<typeof setTimeout>;
            const found = await Promise.race([
                loadRegisteredGame(id).catch(() => null),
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
    return staffPickGameCards(games);
}

export const getServerSideProps: GetServerSideProps<LandingPageProps> = async (
    context
) => {
    // Invite links need the same public identifiers as the party leader.
    const { lobby, ...rest } = context.query;
    if (!homeQuery(context.query) && !(lobby === "1" && homeQuery(rest)))
        return landingServerSideProps(context);
    return withSsrTiming(context.res, async () => {
        const [result, games] = await Promise.all([
            landingServerSideProps(context),
            measureSsrStage("ssr_games", readHomeGames).catch(() => []),
        ]);
        if (!("props" in result)) return result;
        const props = await result.props;
        return {
            props: {
                ...props,
                consoleGames: gameShelf(props.initialFeed.cards, games),
            },
        };
    });
};
