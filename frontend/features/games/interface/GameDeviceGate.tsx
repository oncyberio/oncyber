import { useEffect, useState, type ReactNode } from "react";
import { failLobbyDestination } from "@utils/lobbyDestinationBridge";
import type { GameEntry } from "../catalog";
import { deviceNotice, gameOnDevice } from "./gameDevices";
import { gameDevice, type VisitorDevice } from "../health/gameHealth";
import GameUnavailable from "./GameUnavailable";
import { GameNotice } from "./gameControls";

/**
 * Renders the game only on a device it supports (gameDevices.ts). The
 * device is known in the browser only, so nothing is mounted until then:
 * a game that isn't on phones never loads its files on one.
 */
export default function GameDeviceGate({
    game,
    children,
}: {
    game: Pick<GameEntry, "id" | "title" | "devices">;
    children: ReactNode;
}) {
    const [device, setDevice] = useState<VisitorDevice | null>(null);
    useEffect(() => setDevice(gameDevice()), []);
    const blocked = device !== null && !gameOnDevice(game, device);
    useEffect(() => {
        // A lobby trip to a game this device can't play ends at the lobby.
        if (blocked)
            failLobbyDestination(
                deviceNotice(game.title, device),
                `${game.id}-device`,
                false
            );
    }, [blocked, device, game.id, game.title]);

    if (device !== null && !blocked) return <>{children}</>;
    return (
        <GameNotice
            as="main"
            data-game-overlay="device"
            data-game-device-blocked={blocked ? game.id : undefined}
            style={{ position: "fixed" }}
        >
            {blocked && (
                <GameUnavailable
                    game={game.id}
                    title={game.title}
                    heading={deviceNotice(game.title, device)}
                >
                    {game.devices.includes("desktop")
                        ? "You can play it on a computer."
                        : "You can play it on a phone."}
                </GameUnavailable>
            )}
        </GameNotice>
    );
}
