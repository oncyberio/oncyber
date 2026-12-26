import Head from "next/head";
import { useRouter } from "next/router";
import { nodeEnv } from "@env";
import { isPartyId } from "./room/gamePartyJoin";
import GamePage from "./GamePage";
import { PARK } from "./townsfolk/npcCast";
import GameDeviceGate from "./interface/GameDeviceGate";
import GameKillSwitchGate from "./health/GameKillSwitchGate";
import type { GameRouteProps } from "./gameRouteProps";
import {
    committedFrame,
    devFrame,
    devFramesAllowed,
    LOCAL_RELEASES_PATH,
    type GameFrame,
} from "./publish/gameRelease";

// The sandbox cannot read the page's query. Send one literal switch to a
// matching house game on a test site, never the page's other parameters.
function netplayFrame(
    game: GameRouteProps["game"],
    frame: GameFrame,
    query: Record<string, unknown>
): GameFrame {
    const flag =
        game.id === "hotfoot"
            ? "prediction"
            : game.id === "ace"
            ? "predictServe"
            : game.id === PARK
            ? "parallelRaces"
            : null;
    if (
        !flag ||
        query[flag] !== "1" ||
        !devFramesAllowed() ||
        (game.registered && !game.house) ||
        !frame ||
        frame.preview !== undefined ||
        frame.hostFeatures?.length ||
        frame.products ||
        frame.npcCast ||
        query.privyTest !== undefined
    )
        return frame;

    // Accept only the server's clean paths. Keep the dev page-origin fragment.
    const { src, source, release } = frame;
    if (source === "dev") {
        const base = src.split("#")[0];
        if (devFrame(base)?.src !== base || base.includes("?")) return frame;
        return {
            ...frame,
            src: base + "?" + flag + "=1" + src.slice(base.length),
        };
    }
    const local =
        (source === "committed" || source === "draft") &&
        src === committedFrame(game.id).src;
    const hosted =
        source === "hosted" &&
        /^[0-9a-f]{16}$/.test(release ?? "") &&
        src === `${LOCAL_RELEASES_PATH}/${game.id}/${release}/index.html`;
    return local || hosted ? { ...frame, src: `${src}?${flag}=1` } : frame;
}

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
    frame: selected,
    canonical,
}: GameRouteProps) {
    const { query } = useRouter();
    const frame = netplayFrame(game, selected, query);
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
                            isPartyId(query.join) ? query.join : null,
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
