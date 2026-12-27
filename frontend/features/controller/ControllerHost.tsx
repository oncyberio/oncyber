import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { createGlobalStyle } from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import OncyberMenu from "@features/oncyber-menu/OncyberMenu";
import { watchMenuKey } from "@features/oncyber-menu/menuKey";
import {
    activePad,
    lastDevice,
    onDeviceChange,
} from "../../../games/runtime/src/pad";
import {
    createPadNavigator,
    focusables,
} from "../../../games/runtime/src/padMenu";
import { rumble } from "../../../games/runtime/src/rumble";
import ControllerPanel from "./ControllerPanel";
import ControllerRemap from "./ControllerRemap";
import {
    controllerPanelOpen,
    controllerRemapOpen,
    hostOncyberMenu,
    oncyberMenuOpen,
    restoreControllerSettings,
    setControllerPanelOpen,
    worldButton,
} from "./controllerStore";
import { joyConLink } from "./joyConLink";
import { padHardware } from "./padHardware";
import LocalPlayersCard from "./LocalPlayersCard";
import {
    localPlayers,
    noLocalPlayers,
    subscribeLocalPlayers,
    watchLocalPlayers,
} from "./localPlayers";
import { usePadConnected } from "./usePadConnected";
import {
    backToWorld,
    chooseMainAction,
    consoleInput,
    crossDock,
    drawsAlone,
    focusDock,
    focusedDock,
    landingGrid,
    moveOnGrid,
    openOverlay,
    wrapFocus,
    ownsPad,
    padBack,
    padPress,
    padWorld,
    pressArrow,
    pressDock,
    pressKey,
    pressMenuRow,
    pressStart,
    shown,
    startDown,
    startScreen,
} from "./pagePad";

const blur = () => (document.activeElement as HTMLElement | null)?.blur?.();
/** The landing's bars above and below the grid, while one has focus. */
const focusedBar = (bar: "header" | "[data-landing-footer]") =>
    landingGrid()
        ? document.activeElement?.closest<HTMLElement>(bar) ?? null
        : null;

/** Reads the controller for the whole page. See pagePad.ts for the rule. */
export function startPagePad() {
    let overlay: HTMLElement | null = null;
    const scope = (): ParentNode | null => {
        if (!ownsPad()) return null;
        const top = openOverlay();
        if (top !== overlay) {
            overlay = top;
            // A panel opened from the pad starts on its first control.
            if (top && !top.contains(document.activeElement)) {
                const items = focusables(top);
                (
                    items.find(
                        (one) => !/^close\b/i.test(one.ariaLabel ?? "")
                    ) ?? items[0]
                )?.focus();
            }
        }
        if (top && lastDevice() === "gamepad") chooseMainAction(top);
        // The Start screen has its own way through its parts (onDirection).
        if (top && top === startScreen()) return null;
        if (top) return top;
        const dock =
            focusedDock() ??
            focusedBar("header") ??
            focusedBar("[data-landing-footer]");
        if (dock) return dock;
        // Pages with neither a world nor the grid: every control on them.
        return padWorld() || landingGrid() ? null : document.body;
    };
    let scrolling = 0;
    const scroll = () => {
        scrolling = requestAnimationFrame(scroll);
        if (!ownsPad() || padWorld()) return;
        const pad = activePad();
        const y = pad?.axes[3] ?? 0;
        if (Math.abs(y) < 0.2) return;
        const inside = openOverlay();
        const box =
            inside &&
            [
                inside,
                ...Array.from(inside.querySelectorAll<HTMLElement>("*")),
            ].find((one) => one.scrollHeight > one.clientHeight + 8);
        (box ?? document.scrollingElement)?.scrollBy(0, y * 18);
    };
    scrolling = requestAnimationFrame(scroll);
    const navigator_ = createPadNavigator({
        scope,
        enabled: () => ownsPad(),
        // In a world the stick keeps walking while the dock has focus.
        stick: () => !padWorld() || !!openOverlay(),
        onEdge(direction) {
            const overlay = openOverlay();
            if (overlay) {
                if (wrapFocus(overlay, direction)) void rumble("tap");
                return;
            }
            if (crossDock(direction)) return void rumble("tap");
            if (
                focusedBar("header") ? direction === "down" : direction === "up"
            )
                blur();
        },
        onPress: padPress,
        onBack() {
            if (!openOverlay()) return blur();
            padBack();
            backToWorld();
        },
        onDirection(direction) {
            if (!ownsPad()) return;
            if (startScreen())
                return void (pressArrow(direction) && rumble("tap"));
            const world = padWorld();
            if (openOverlay() || world?.game) return;
            const moved = world
                ? world.chat?.(direction) || focusDock()
                : moveOnGrid(direction);
            if (moved) void rumble("tap");
        },
        onButton(name) {
            // The screen that changes buttons reads every one but this.
            if (name === "button-start" && controllerRemapOpen())
                return pressStart();
            if (!ownsPad()) return;
            if (name === "button-start") return pressStart();
            const menu = startScreen();
            if (menu) {
                const at = document.activeElement as HTMLElement;
                if (name === "button-b") {
                    // Its first page tells a press from a hold by itself.
                    if (menu.matches("[data-hold-back]")) return;
                    void rumble("back");
                    pressKey("Escape");
                } else if (name === "button-a") {
                    if (!menu.contains(at)) return;
                    void rumble("select");
                    padPress(at);
                } else if (pressMenuRow(name)) void rumble("select");
                return;
            }
            if (oncyberMenuOpen()) return;
            const world = padWorld();
            if (openOverlay() || world?.game) return;
            if (world) {
                if (
                    (name === "button-a" || name === "button-b") &&
                    world.chat?.(name === "button-a" ? "press" : "back")
                )
                    return void rumble(name === "button-a" ? "select" : "back");
                if (name === "button-b") {
                    if (world.back?.()) void rumble("back");
                    return;
                }
                // Cross with the dock in focus is the dock's.
                if (name === "button-a" && focusedDock()) return;
                const opens =
                    name === worldButton("button-y")
                        ? "emotes"
                        : name === worldButton("button-select")
                        ? "search"
                        : null;
                if (opens && pressDock(opens)) void rumble("select");
                return;
            }
            if (!landingGrid()) return;
            if (name === "button-a") {
                void rumble("select");
                pressKey("Enter");
            } else if (name === "button-b") pressKey("Escape");
            else if (name === "left-bumper" || name === "right-bumper") {
                void rumble("tap");
                pressKey(name === "left-bumper" ? "PageUp" : "PageDown");
            } else if (name === "button-y") {
                const search = document.getElementById("landing-search");
                if (shown(search)) search.focus();
            } else if (name === "button-x") {
                void rumble("select");
                document.getElementById("open-create")?.click();
            }
        },
    });
    return () => {
        cancelAnimationFrame(scrolling);
        navigator_.dispose();
    };
}

const HOME_START = ".account-profile,.sign-in";
/**
 * Home reads the controller itself, and presses the visitor's account for
 * Start. Start is the Oncyber menu everywhere, so the menu takes that press:
 * a scripted click on the account while Start is down can only be Home's.
 */
function takeHomeStart(event: MouseEvent) {
    if (
        event.isTrusted ||
        !consoleInput() ||
        !(event.target as Element | null)?.closest?.(HOME_START) ||
        !startDown()
    )
        return;
    event.preventDefault();
    event.stopImmediatePropagation();
    pressStart();
}

/**
 * Full screen draws one element and what is inside it. A space on a phone
 * puts only itself there, so the page's own screens go in with it.
 */
const fullScreen = () => {
    const element = document.fullscreenElement;
    return element && !element.contains(document.body) && !drawsAlone(element)
        ? element
        : null;
};
const watchFullScreen = (listener: () => void) => {
    document.addEventListener("fullscreenchange", listener);
    return () => document.removeEventListener("fullscreenchange", listener);
};

export default function ControllerHost() {
    const connected = usePadConnected();
    useEffect(restoreControllerSettings, []);
    // Losing the last pad should return an open panel to its pairing guide.
    useEffect(() => () => setControllerPanelOpen(false), []);
    useEffect(hostOncyberMenu, []);
    useEffect(() => watchMenuKey(), []);
    useEffect(() => {
        if (!connected) return;
        void padHardware.reopen();
        void joyConLink.reopen();
        // The first button exposes the controller to the browser. Wait for
        // release so that same press cannot change a setting or go back.
        let stop: (() => void) | undefined;
        let frame = 0;
        const start = () => {
            if (
                controllerPanelOpen() &&
                activePad()?.buttons.some((button) => button?.pressed)
            ) {
                frame = requestAnimationFrame(start);
            } else {
                stop = startPagePad();
            }
        };
        start();
        document.addEventListener("click", takeHomeStart, true);
        const root = document.documentElement;
        const unsubscribe = onDeviceChange((device) => {
            if (device === "gamepad") root.dataset.input = "gamepad";
            else delete root.dataset.input;
        });
        return () => {
            cancelAnimationFrame(frame);
            stop?.();
            document.removeEventListener("click", takeHomeStart, true);
            unsubscribe();
            delete root.dataset.input;
        };
    }, [connected]);
    // Someone else on this computer: watched while there is a controller, and
    // for as long as one that was unplugged may come back.
    const { players, adding } = useSyncExternalStore(
        subscribeLocalPlayers,
        localPlayers,
        noLocalPlayers
    );
    const watching = connected || players.length > 0 || adding;
    useEffect(() => (watching ? watchLocalPlayers() : undefined), [watching]);
    const inside = useSyncExternalStore(
        watchFullScreen,
        fullScreen,
        () => null
    );
    const screens = (
        <>
            <LocalPlayersCard />
            <OncyberMenu />
            <ControllerPanel />
            <ControllerRemap />
        </>
    );
    return (
        <>
            <PadFocus />
            {inside ? createPortal(screens, inside) : screens}
        </>
    );
}

/* Browsers hide the ring after a mouse click; a controller always needs it.
   What marks its choice another way (the landing's cards, a panel whose rows
   fill white) says data-pad-plain. A panel and its title take the focus when
   it opens, and are nothing to choose. */
const PadFocus = createGlobalStyle`
    html[data-input="gamepad"] :is(a, button, input, select, textarea, [role], [tabindex]):focus:not(canvas, dialog, [role="dialog"], h1, h2, h3):not([data-grid-scroll]):not([data-pad-plain]):not([data-pad-plain] *):not([data-card-id]) {
        outline: ${base.focus.width}px solid ${base.color.ink} !important;
        outline-offset: ${base.focus.offsetLoose}px !important;
    }
`;
