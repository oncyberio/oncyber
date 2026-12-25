import type { GetServerSideProps } from "next";
import { landingServerSideProps } from "@utils/serverside/landingServerSideProps";
import { measureSsrStage, withSsrTiming } from "@utils/serverside/ssrTiming";
import { readStaffPickIds } from "@utils/staffPicks";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { publicGames } from "@features/games/publish/searchGames";
import { staffPickGameCards } from "@features/games/interface/staffPickCards";
import {
    gameShelf,
    homeQuery,
} from "@features/landing-carousel/console/catalog";
import type { LandingPageProps } from "@features/landing-carousel/types";

export { default } from "./landing-carousel";

async function readHomeGames() {
    if (!gamesPreviewEnabled()) return [];
    const [{ loadRegisteredGame }, { linkedGameIds }] = await Promise.all([
        import("@features/games/publish/publishedGamesServer"),
        import("@features/games/gameSlugServer"),
    ]);
    const games = await publicGames({
        linked: linkedGameIds,
        picks: readStaffPickIds,
        load: loadRegisteredGame,
    });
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
