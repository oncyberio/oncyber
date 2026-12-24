import Head from "next/head";
import { useRouter } from "next/router";
import { nodeEnv } from "@env";
import GamePage from "./GamePage";
import { PARK } from "./townsfolk/npcCast";
import GameDeviceGate from "./interface/GameDeviceGate";
import GameKillSwitchGate from "./health/GameKillSwitchGate";
import type { GameRouteProps } from "./gameRouteProps";

/**
 * A game's page, wherever the site serves it: /games/<id>
 * (pages/games/[game].tsx) and, for a game with a slug, /<slug>
 * (pages/[slug].tsx). One component and one set of props (gameRouteProps.ts,
 * built on the server by gameRouteServer.ts), so the two addresses cannot
 * come apart. Both name the same canonical address.
 */
export default function GameRoute({
    game,
    killSwitch,
    frame,
    canonical,
}: GameRouteProps) {
    const { query } = useRouter();
    const privyTest = Array.isArray(query.privyTest)
        ? query.privyTest[0]
        : query.privyTest;
    // A wallet test always runs the published game, even for its publisher.
    // A client-side change of editing mode needs a clean frame too.
    const liveMode =
        (game.id === PARK || game.id === "birdwatching") &&
        (nodeEnv.TEMPO_MAINNET || nodeEnv.GAME_CHECKOUT_HOST) &&
        privyTest === "1"
            ? "published"
            : query.live !== undefined
            ? "live"
            : "auto";
    return (
        <>
            <Head>
                <title>{`${game.title} · Oncyber`}</title>
                <meta name="robots" content="noindex,nofollow" />
                <link rel="canonical" href={canonical} />
            </Head>
            <GameDeviceGate game={game}>
                <GameKillSwitchGate
                    game={game.id}
                    title={game.title}
                    killSwitch={killSwitch}
                >
                    <GamePage
                        key={JSON.stringify([
                            frame?.src,
                            frame?.preview,
                            liveMode,
                        ])}
                        game={game}
                        frame={frame}
                        liveMode={liveMode}
                    />
                </GameKillSwitchGate>
            </GameDeviceGate>
        </>
    );
}
