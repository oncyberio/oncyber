import React, {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import styled from "styled-components";
import {
    actionTokens,
    baseTokens as base,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { DockMoreAction } from "@features/content-host/DockMorePanel";
import { ExperienceIcon } from "@features/content-host/ExperienceShell";
import {
    buttonLabel,
    connectedPads,
    currentFamily,
} from "../../../games/runtime/src/pad";
import { rumble, rumblePattern } from "../../../games/runtime/src/rumble";
import {
    controllerGameButtons,
    controllerInvertLook,
    controllerPanelOpen,
    controllerVibration,
    setControllerInvertLook,
    setControllerPanelOpen,
    setControllerRemapOpen,
    setControllerVibration,
    subscribeControllerSettings,
} from "./controllerStore";
import { landingGrid, padWorld } from "./pagePad";
import { padHardware } from "./padHardware";

const no = () => false;

export function usePadConnected() {
    const [connected, setConnected] = useState(false);
    useEffect(() => {
        const read = () => setConnected(connectedPads().length > 0);
        read();
        window.addEventListener("gamepadconnected", read);
        window.addEventListener("gamepaddisconnected", read);
        return () => {
            window.removeEventListener("gamepadconnected", read);
            window.removeEventListener("gamepaddisconnected", read);
        };
    }, []);
    return connected;
}

/** The "Controller" row of a More menu, while a controller is plugged in. */
export function ControllerMoreRow() {
    if (!usePadConnected()) return null;
    return (
        <DockMoreAction
            icon="gamepad"
            label="Controller"
            onClick={() => setControllerPanelOpen(true)}
        />
    );
}

type Row = [does: string, buttons: string];
function legend(): Row[] {
    const name = (button: string) => buttonLabel(button, currentFamily());
    const menu: Row[] = [
        ["Choose", "D-pad"],
        ["Press", name("button-a")],
        ["Back", name("button-b")],
    ];
    if (padWorld()?.game)
        return [
            ["Bottom bar", "D-pad down"],
            ["Menu", name("button-start")],
            ...menu,
        ];
    if (padWorld())
        return [
            ["Walk", "Left stick"],
            ["Look", "Right stick"],
            ["Run", name("right-trigger")],
            ["Jump", name("button-a")],
            ["Emotes", name("button-y")],
            ["Search worlds", name("button-select")],
            ["Bottom bar", "D-pad"],
            ["Menu", name("button-start")],
        ];
    if (landingGrid())
        return [
            ["Move", "Left stick or D-pad"],
            ["Open", name("button-a")],
            ["Back", name("button-b")],
            ["Search", name("button-y")],
            [
                "Previous and next page",
                `${name("left-bumper")}, ${name("right-bumper")}`,
            ],
            ["Menu", name("button-start")],
        ];
    return [...menu, ["Scroll", "Right stick"]];
}

export default function ControllerPanel() {
    const open = useSyncExternalStore(
        subscribeControllerSettings,
        controllerPanelOpen,
        no
    );
    return open ? <Panel /> : null;
}

function Panel() {
    const vibration = useSyncExternalStore(
        subscribeControllerSettings,
        controllerVibration,
        () => true
    );
    const inverted = useSyncExternalStore(
        subscribeControllerSettings,
        controllerInvertLook,
        no
    );
    const linked = useSyncExternalStore(
        padHardware.subscribe,
        padHardware.connected,
        no
    );
    const buttons = useSyncExternalStore(
        subscribeControllerSettings,
        controllerGameButtons,
        () => null
    );
    const [note, setNote] = useState("");
    const first = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        first.current?.focus();
        return () => {
            if (before?.isConnected) before.focus({ preventScroll: true });
        };
    }, []);
    const playstation = currentFamily() === "playstation";
    const close = () => setControllerPanelOpen(false);

    const feel = () => {
        rumblePattern([
            { at: 0, weak: 0.15, ms: 90 },
            { at: 140, weak: 0.3, strong: 0.1, ms: 90 },
            { at: 280, weak: 0.5, strong: 0.3, ms: 90 },
            { at: 420, weak: 0.8, strong: 1, ms: 180 },
        ]);
        void padHardware.play({
            left: { kind: "shake", from: 0.1, strength: 0.5, hz: 28 },
            right: { kind: "click", from: 0.3, to: 0.6, strength: 0.9 },
            light: base.color.accent,
        });
        if (linked)
            setNote("Pull both triggers. They go back to normal on close.");
    };
    useEffect(() => () => void padHardware.reset(), []);

    return (
        <Shade
            onPointerDown={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <Card
                role="dialog"
                aria-modal="true"
                aria-label="Controller"
                data-controller-panel=""
                onKeyDown={(event) => {
                    if (event.key !== "Escape") return;
                    event.preventDefault();
                    event.stopPropagation();
                    close();
                }}
            >
                <header>
                    <h2>Controller</h2>
                    <button
                        type="button"
                        className="close"
                        aria-label="Close controller settings"
                        onClick={close}
                    >
                        <ExperienceIcon name="x" size={16} />
                    </button>
                </header>
                <dl>
                    {legend().map(([does, buttons]) => (
                        <div key={does}>
                            <dt>{does}</dt>
                            <dd>{buttons}</dd>
                        </div>
                    ))}
                </dl>
                {buttons && (
                    <button
                        ref={first}
                        type="button"
                        className="row"
                        onClick={() => setControllerRemapOpen(true)}
                    >
                        <span>Change this game’s buttons</span>
                        <span aria-hidden="true">→</span>
                    </button>
                )}
                <button
                    ref={buttons ? undefined : first}
                    type="button"
                    role="switch"
                    aria-checked={vibration}
                    className="row"
                    onClick={() => {
                        setControllerVibration(!vibration);
                        if (!vibration) void rumble("hit");
                    }}
                >
                    <span>Vibration</span>
                    <span>{vibration ? "On" : "Off"}</span>
                </button>
                <button
                    type="button"
                    role="switch"
                    aria-checked={inverted}
                    className="row"
                    onClick={() => {
                        setControllerInvertLook(!inverted);
                        void rumble("select");
                    }}
                >
                    <span>Invert look (stick up looks down)</span>
                    <span>{inverted ? "On" : "Off"}</span>
                </button>
                {playstation && padHardware.supported() && !linked && (
                    <button
                        type="button"
                        className="row"
                        onClick={async () => {
                            setNote("");
                            if (!(await padHardware.connect()))
                                setNote(
                                    "Not connected. Choose your controller in the browser’s list; a click may be needed instead of a button press."
                                );
                        }}
                    >
                        <span>Connect PS5 triggers and light</span>
                        <span aria-hidden="true">→</span>
                    </button>
                )}
                {linked && (
                    <p className="row still">
                        <span>PS5 triggers and light</span>
                        <span>Connected</span>
                    </p>
                )}
                <button
                    type="button"
                    className="row"
                    disabled={!vibration}
                    onClick={feel}
                >
                    <span>Feel a test</span>
                    <span aria-hidden="true">→</span>
                </button>
                {note && <p role="status">{note}</p>}
            </Card>
        </Shade>
    );
}

const Shade = styled.div`
    position: fixed;
    inset: 0;
    z-index: 10000;
    display: grid;
    place-items: center;
    padding: 16px;
`;

const Card = styled.section`
    box-sizing: border-box;
    width: min(360px, 100%);
    max-height: 100%;
    overflow-y: auto;
    display: grid;
    gap: 8px;
    padding: 16px;
    border: 1px solid ${base.color.line.subtle};
    border-radius: 24px;
    background: ${lobby.glass.fallback};
    box-shadow: ${lobby.glass.shadow};
    color: ${lobby.color.ink};
    font-family: ${base.font.sans};
    font-size: ${base.font.size.md}px;
    line-height: 20px;
    header {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }
    h2 {
        margin: 0;
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.medium};
    }
    button {
        color: inherit;
        font: inherit;
        cursor: pointer;
    }
    .close {
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border: 0;
        border-radius: 50%;
        background: ${base.color.line.faint};
    }
    dl {
        margin: 0 0 8px;
        display: grid;
        gap: 6px;
    }
    dl > div {
        display: flex;
        justify-content: space-between;
        gap: 12px;
    }
    dt {
        color: ${lobby.color.secondary};
    }
    dd {
        margin: 0;
        text-align: right;
    }
    .experience-icon {
        filter: invert(1);
    }
    .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        width: 100%;
        min-height: 44px;
        box-sizing: border-box;
        margin: 0;
        padding: 10px 12px;
        border: 1px solid ${base.color.line.subtle};
        border-radius: ${base.radius.control}px;
        background: transparent;
        text-align: left;
        transition: background ${base.motion.fast}ms ease;
    }
    button.row:hover:not(:disabled) {
        background: ${base.color.line.faint};
    }
    .row:disabled {
        opacity: 0.4;
        cursor: default;
    }
    .still {
        color: ${lobby.color.secondary};
    }
    [role="status"] {
        margin: 0;
        color: ${lobby.color.secondary};
        font-size: ${base.font.size.sm}px;
    }
    button:focus-visible {
        outline: ${actionTokens.state.focusWidth}px solid
            ${actionTokens.state.focusRing};
        outline-offset: ${actionTokens.state.focusOffset}px;
    }
    @media (prefers-reduced-motion: reduce) {
        .row {
            transition: none;
        }
    }
`;
