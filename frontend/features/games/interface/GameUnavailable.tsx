import { useRef, type ReactNode } from "react";
import ExperienceShell from "@features/content-host/ExperienceShell";
import { requestLobbyDestinationBack } from "@utils/lobbyDestinationBridge";
import { ActionButton } from "./gameControls";

/** The page can still offer Start when the game itself cannot be mounted. */
export default function GameUnavailable({
    game,
    title,
    heading,
    children,
}: {
    game: string;
    title: string;
    heading: string;
    children: ReactNode;
}) {
    // The same way out from Start, including when the lobby owns this trip.
    const lobby = useRef<HTMLAnchorElement>(null);
    const back = () => lobby.current?.click();
    return (
        <>
            <div role="status">
                <h1 style={{ margin: 0, fontWeight: 500, fontSize: 28 }}>
                    {heading}
                </h1>
                <p style={{ margin: "14px 0 22px", opacity: 0.8 }}>
                    {children}
                </p>
                <ActionButton
                    ref={lobby}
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
            <ExperienceShell
                title={title}
                dockAway
                onExit={back}
                onBack={back}
                menu={{
                    id: game,
                    kind: "game",
                    game: true,
                    leaveLabel: "Back to lobby",
                }}
            />
        </>
    );
}
