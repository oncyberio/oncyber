import React, {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import styled from "styled-components";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { PanelClose } from "@features/content-host/PanelClose";
import { panelIconInk, panelSelection } from "@features/lobby/lobbyPanelStyles";
import { ExperienceIcon } from "@features/content-host/ExperienceShell";
import {
    buttonLabel,
    connectedPads,
    currentFamily,
} from "../../../games/runtime/src/pad";
import { rumble, rumblePattern } from "../../../games/runtime/src/rumble";
import {
    controllerFromMore,
    controllerGameButtons,
    controllerInvertLook,
    controllerPanelOpen,
    controllerVibration,
    setControllerInvertLook,
    setControllerPanelOpen,
    setControllerRemapOpen,
    setControllerVibration,
    subscribeControllerSettings,
    worldButton,
} from "./controllerStore";
import { PadGlyph, type PadHint } from "./PadGlyph";
import {
    dockSurface,
    dockMetrics,
    dockPlacement,
    dockHeading,
    dockSwitch,
    dockRowSize,
    dockFocus,
} from "@features/content-host/dockPanelStyles";
import { useDockPlacement } from "@features/content-host/useDockPlacement";
import Icon from "@features/landing-carousel/components/Icon";
import { landingGrid, padWorld, pressDock } from "./pagePad";
import { joyConLink } from "./joyConLink";
import { padHardware } from "./padHardware";
import {
    addLocalPlayer,
    localAvatar,
    localPlayers,
    noLocalPlayers,
    removeLocalPlayer,
    roomForLocal,
    subscribeLocalPlayers,
} from "./localPlayers";
import ControllerGuide from "./ControllerGuide";
import { usePadConnected } from "./usePadConnected";

const no = () => false;
const noHands: readonly ("left" | "right")[] = [];

function legend(): PadHint[] {
    const menu: PadHint[] = [
        ["Choose", "dpad"],
        ["Press", "menu-select"],
        ["Back", "menu-back"],
    ];
    if (padWorld()?.game)
        return [["Menu", "button-start"], ["Bottom bar", "dpad-down"], ...menu];
    if (padWorld())
        return [
            ["Walk", "left-stick"],
            ["Look", "right-stick"],
            ["Run", worldButton("right-trigger")],
            ["Jump", worldButton("button-a")],
            ["Emotes", worldButton("button-y")],
            ["Search worlds", worldButton("button-select")],
            ["Bottom bar", "dpad"],
            ["Menu", "button-start"],
        ];
    if (landingGrid())
        return [
            ["Move", "left-stick", "dpad"],
            ["Open", "button-a"],
            ["Back", "button-b"],
            ["Search", "button-y"],
            ["Previous and next page", "left-bumper", "right-bumper"],
            ["Menu", "button-start"],
        ];
    return [...menu, ["Scroll", "right-stick"]];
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
    const hands = useSyncExternalStore(
        joyConLink.subscribe,
        joyConLink.hands,
        () => noHands
    );
    const buttons = useSyncExternalStore(
        subscribeControllerSettings,
        controllerGameButtons,
        () => null
    );
    // Read as it opens: a gallery only counts as a world while it walks.
    const [world] = useState(padWorld);
    const changes = buttons ? "game" : world && !world.game ? "world" : null;
    const [note, setNote] = useState("");
    const connected = usePadConnected();
    const [preferences, setPreferences] = useState(false);
    const [startedOffline] = useState(!connected);
    const setup = !connected && !preferences;
    const first = useRef<HTMLButtonElement>(null);
    const shade = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        return () => {
            if (before?.isConnected) before.focus({ preventScroll: true });
        };
    }, []);
    useEffect(() => {
        if (connected) setPreferences(false);
        const target = setup
            ? shade.current?.querySelector<HTMLButtonElement>(
                  '[aria-pressed="true"]'
              )
            : first.current;
        target?.focus({ preventScroll: true });
    }, [setup, connected]);
    const { players } = useSyncExternalStore(
        subscribeLocalPlayers,
        localPlayers,
        noLocalPlayers
    );
    const family = currentFamily();
    const playstation = family === "playstation";
    const joyCon = family.startsWith("joy-con");
    // The browser asks for each Joy-Con on its own.
    const unlinked =
        family === "joy-con"
            ? hands.length < 2
            : !hands.includes(family === "joy-con-left" ? "left" : "right");
    const close = () => setControllerPanelOpen(false);
    const fromMore = controllerFromMore();
    useDockPlacement(shade, fromMore);
    const back = () => {
        if (!connected && preferences) return setPreferences(false);
        close();
        if (fromMore) pressDock("more");
    };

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
            ref={shade}
            data-from-more={fromMore || undefined}
            onPointerDown={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <Card
                role="dialog"
                aria-modal="true"
                aria-label="Controller"
                data-controller-panel=""
                data-setup={setup || undefined}
                data-pad-plain=""
                onKeyDown={(event) => {
                    if (event.key !== "Escape") return;
                    event.preventDefault();
                    event.stopPropagation();
                    back();
                }}
            >
                <header>
                    {(fromMore || (!connected && preferences)) && (
                        <button
                            type="button"
                            aria-label={
                                !connected && preferences
                                    ? "Back to controller setup"
                                    : "Back to More"
                            }
                            onClick={back}
                        >
                            <Icon name="back" size={18} />
                        </button>
                    )}
                    <h2>Controller</h2>
                    <PanelClose
                        label="Close controller settings"
                        onClick={close}
                    />
                </header>
                {setup ? (
                    <>
                        <ControllerGuide />
                        <button
                            type="button"
                            className="row preferences"
                            onClick={() => setPreferences(true)}
                        >
                            Controller settings{" "}
                            <Icon name="forward" size={16} />
                        </button>
                    </>
                ) : (
                    <>
                        {connected && startedOffline && (
                            <p className="paired" role="status">
                                <Icon name="check" size={16} />
                                Controller connected
                            </p>
                        )}
                        {(family === "joy-con-left" ||
                            family === "joy-con-right") && (
                            <p className="connect">
                                <b>
                                    Connect the{" "}
                                    {family === "joy-con-left"
                                        ? "right"
                                        : "left"}{" "}
                                    Joy-Con too
                                </b>
                                The two become one controller, with a stick to
                                walk and one to look.
                            </p>
                        )}
                        {changes && (
                            <button
                                ref={first}
                                type="button"
                                className="row lead"
                                onClick={() =>
                                    setControllerRemapOpen(true, changes)
                                }
                            >
                                <ExperienceIcon name="gamepad" size={24} />
                                <span>
                                    {changes === "game"
                                        ? "Change this game’s buttons"
                                        : "Change your buttons"}
                                </span>
                                <span aria-hidden="true">→</span>
                            </button>
                        )}
                        {players.map(({ slot, avatar, pad }) => (
                            <button
                                key={slot}
                                type="button"
                                className="row"
                                aria-label={`Remove player ${slot}`}
                                onClick={() => {
                                    removeLocalPlayer(slot);
                                    // The row under the finger is gone.
                                    first.current?.focus();
                                }}
                            >
                                <span className="who">
                                    <img
                                        src={localAvatar(avatar).image}
                                        alt=""
                                    />
                                    Player {slot}, {localAvatar(avatar).name}
                                </span>
                                <span>{pad < 0 ? "Unplugged" : "Remove"}</span>
                            </button>
                        ))}
                        {roomForLocal() && (
                            <button
                                type="button"
                                className="row"
                                onClick={() => {
                                    close();
                                    addLocalPlayer();
                                }}
                            >
                                <span>Add a player on this computer</span>
                                <span aria-hidden="true">→</span>
                            </button>
                        )}
                        <button
                            ref={changes ? undefined : first}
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
                        {joyCon && joyConLink.supported() && unlinked && (
                            <button
                                type="button"
                                className="row"
                                onClick={async () => {
                                    setNote("");
                                    if (!(await joyConLink.connect()))
                                        setNote(
                                            "Not connected. Choose the Joy-Con in the browser’s list; a click may be needed instead of a button press."
                                        );
                                }}
                            >
                                <span>
                                    {hands.length
                                        ? `Connect the ${
                                              hands[0] === "left"
                                                  ? "right"
                                                  : "left"
                                          } Joy-Con’s motion`
                                        : "Connect Joy-Con motion"}
                                </span>
                                <span aria-hidden="true">→</span>
                            </button>
                        )}
                        {joyCon && hands.length > 0 && (
                            <p className="row still">
                                <span>Joy-Con motion</span>
                                <span>
                                    {hands.length > 1
                                        ? "Connected"
                                        : hands[0] === "left"
                                        ? "Left connected"
                                        : "Right connected"}
                                </span>
                            </p>
                        )}
                        {connected && (
                            <button
                                type="button"
                                className="row"
                                disabled={!vibration}
                                onClick={feel}
                            >
                                <span>Feel a test</span>
                                <span aria-hidden="true">→</span>
                            </button>
                        )}
                        {note && <p role="status">{note}</p>}
                        <dl>
                            {legend().map(([does, ...names]) => (
                                <div key={does}>
                                    <dt>{does}</dt>
                                    <dd>
                                        {names.map((name) => (
                                            <PadGlyph
                                                key={name}
                                                name={name}
                                                family={currentFamily()}
                                            />
                                        ))}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </>
                )}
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
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    padding: 16px;
    &[data-from-more] {
        align-items: end;
        ${dockPlacement}
        padding-bottom: var(--more-bottom);
    }
`;

const Card = styled.section`
    ${dockSurface}
    width: min(${dockMetrics.panelWidth}px, 100%);
    max-height: 100%;
    overflow-y: auto;
    @media (min-width: 640px) and (max-height: 500px) {
        &[data-setup] {
            width: min(640px, 100%);
        }
    }
    display: grid;
    gap: 2px;
    grid-template-columns: minmax(0, 1fr);
    padding: 0 14px 12px;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    font-size: ${base.font.size.body}px;
    line-height: 20px;
    header {
        ${dockHeading}
        margin-inline: -14px;
    }
    button {
        color: inherit;
        font: inherit;
        cursor: pointer;
    }
    ${panelIconInk}
    .panel-close {
        font-size: 22px;
        color: ${lobby.color.ink};
    }
    .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        ${dockRowSize}
        box-sizing: border-box;
        margin: 0;
        padding: 6px;
        border: 0;
        border-radius: ${base.radius.control}px;
        background: transparent;
        text-align: left;
        ${panelSelection}
    }
    .row.preferences {
        margin-top: 4px;
        padding-inline: 8px;
        color: ${base.color.secondary};
        font-size: ${base.font.size.md}px;
        &:hover {
            background: ${base.color.line.soft};
        }
    }
    .paired {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 6px 8px;
        animation: dock-panel-in ${base.motion.enter}ms ${base.motion.ease};
        @media (prefers-reduced-motion: reduce) {
            animation: none;
        }
    }
    .row[role="switch"] {
        ${dockSwitch}
        &:focus-visible, html[data-input="gamepad"] &:focus {
            background: ${base.color.line.faint};
            color: inherit;
        }
        ${dockFocus}
    }
    .row > :last-child:not(:first-child) {
        opacity: 0.64;
    }
    .who {
        display: flex;
        align-items: center;
        gap: 10px;
    }
    .who img {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        object-fit: cover;
        background: ${base.color.line.subtle};
    }
    .lead {
        min-height: 48px;
        margin-bottom: 4px;
        padding: 8px 10px;
        border-radius: ${base.radius.card}px;
        border: 1px solid ${landing.color.lineStrong};
        font-weight: ${base.font.weight.medium};
    }
    .lead > :nth-child(2) {
        flex: 1;
    }
    .row:disabled {
        opacity: 0.4;
        cursor: default;
    }
    .connect {
        display: grid;
        gap: 2px;
        margin: 0;
        padding: 2px 6px 8px;
        font-size: ${base.font.size.md}px;
        color: ${lobby.color.secondary};
    }
    .connect b {
        color: ${lobby.color.ink};
        font-weight: ${base.font.weight.medium};
    }
    .still {
        color: ${lobby.color.secondary};
    }
    [role="status"] {
        margin: 0;
        padding: 0 10px;
        color: ${lobby.color.secondary};
        font-size: ${base.font.size.sm}px;
    }
    dl {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 132px), 1fr));
        gap: 8px 14px;
        margin: 8px 0 0;
        padding: 12px 6px 4px;
        border-top: 1px solid ${base.color.line.subtle};
        font-size: ${base.font.size.sm}px;
    }
    dl > div {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }
    dt {
        color: ${lobby.color.secondary};
    }
    dd {
        display: flex;
        gap: 4px;
        margin: 0;
        font-size: 20px;
    }
    .pad-glyph {
        display: inline-flex;
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
        .row {
            transition: none;
        }
    }
`;
