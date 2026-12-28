import { useEffect, useState, type ReactNode } from "react";
import {
    failLobbyDestination,
    requestLobbyDestinationBack,
} from "@utils/lobbyDestinationBridge";
import {
    fetchGameRelease,
    resolveKillSwitch,
    type GameKillSwitch,
} from "./gameDisabled";
import { ActionButton, GameNotice } from "../interface/gameControls";

type GateProps = {
    game: string;
    title: string;
    killSwitch: GameKillSwitch | null | undefined;
    children: ReactNode;
};

/**
 * Renders the game only when the kill switch allows it (gameDisabled.ts).
 * A paused game is never mounted, so none of its files are requested; the
 * visitor sees why and a way back to the lobby.
 */
export default function GameKillSwitchGate(props: GateProps) {
    // Start can switch games without unmounting this route. A previous
    // game's "play" must never mount the next one before its check finishes.
    const { game, killSwitch } = props;
    const key = JSON.stringify([
        game,
        !!killSwitch?.paused,
        killSwitch?.releases ?? [],
    ]);
    return <CheckedGame key={key} {...props} />;
}

function CheckedGame({ game, title, killSwitch, children }: GateProps) {
    // Decided on the server when it can be, so a paused game never flashes.
    const [state, setState] = useState<"checking" | "paused" | "play">(
        killSwitch?.paused
            ? "paused"
            : killSwitch?.releases?.length
            ? "checking"
            : "play"
    );
    useEffect(() => {
        if (state !== "checking") return;
        let current = true;
        void resolveKillSwitch(killSwitch, () => fetchGameRelease(game)).then(
            (next) => current && setState(next)
        );
        return () => {
            current = false;
        };
    }, []);
    useEffect(() => {
        // A lobby trip to a paused game ends at the lobby, with the reason.
        if (state === "paused")
            failLobbyDestination(
                `${title} is paused for now.`,
                `${game}-paused`,
                false
            );
    }, [state]);

    if (state === "play") return <>{children}</>;
    return (
        <GameNotice
            as="main"
            // A page overlay like the others the page puts over a game
            // (docs/games/safe-area.md); here there is no game under it.
            data-game-overlay="paused"
            data-game-paused={state === "paused" ? game : undefined}
            style={{ position: "fixed" }}
        >
            {state === "paused" && (
                <div role="status">
                    <h1 style={{ margin: 0, fontWeight: 500, fontSize: 28 }}>
                        This game is paused
                    </h1>
                    <p style={{ margin: "14px 0 22px", opacity: 0.8 }}>
                        {title} is taking a short break while we fix something.
                        Your saved progress is safe.
                    </p>
                    <ActionButton
                        as="a"
                        $variant="white"
                        $shape="pill"
                        href="/?lobby=1"
                        onClick={(event) => {
                            if (requestLobbyDestinationBack())
                                event.preventDefault();
                        }}
                    >
                        Back to lobby
                    </ActionButton>
                </div>
            )}
        </GameNotice>
    );
}
