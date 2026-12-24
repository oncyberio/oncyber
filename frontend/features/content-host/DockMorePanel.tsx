import React, {
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import styled, { css } from "styled-components";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import {
    mobileDockPanelLayout,
    mobileDockPanelMotion,
    panelIconInk,
} from "@features/lobby/lobbyPanelStyles";
import { moveMenuFocus } from "@features/games/interface/gameControls";
import { currentFamily } from "../../../games/runtime/src/pad";
import { padPicture } from "../../../games/runtime/src/padPicture";
import { moveFocus, type Direction } from "../../../games/runtime/src/padMenu";
import { backToWorld, wrapFocus } from "@features/controller/pagePad";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import { usePadConnected } from "@features/controller/usePadConnected";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import { nativeUtilitySurface } from "./NativeVisitorPanel";
import { ExperienceIcon, ExperiencePanel } from "./ExperienceShell";

export interface DockMoreItem {
    label: string;
    onClick(): void;
}

const ARROWS: Record<string, Direction> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
};

/** Holds a More menu's actions. The arrow keys go the way they point. */
export function DockMoreBody({ children }: { children: React.ReactNode }) {
    return (
        <div
            className="more-panel-body"
            onKeyDown={(event) => {
                const direction = ARROWS[event.key];
                if (direction) {
                    event.preventDefault();
                    if (!moveFocus(event.currentTarget, direction))
                        wrapFocus(event.currentTarget.parentElement, direction);
                } else moveMenuFocus(event);
            }}
        >
            {children}
        </div>
    );
}

/** Leaves as it came: what React takes away fades out as a still copy. */
function fadeOut(panel: HTMLElement | null) {
    if (
        !panel?.parentElement ||
        !panel.animate ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
        return;
    const still = panel.cloneNode(true) as HTMLElement;
    still.removeAttribute("id");
    still.removeAttribute("aria-label");
    still.setAttribute("aria-hidden", "true");
    still.inert = true;
    // A copied canvas is empty until it is drawn again.
    const drawn = panel.querySelectorAll("canvas");
    still.querySelectorAll("canvas").forEach((canvas, index) => {
        if (drawn[index].width)
            canvas.getContext("2d")?.drawImage(drawn[index], 0, 0);
    });
    still.style.animation = "none";
    still.style.pointerEvents = "none";
    panel.parentElement.append(still);
    const gone = () => still.remove();
    still
        .animate({ opacity: [1, 0] }, { duration: base.motion.standard })
        .finished.then(gone, gone);
}

/** The way out, in the corner: a cross, or the controller's own button. */
export function DockMoreClose({ onClose }: { onClose(): void }) {
    const family = usePadInHand();
    const button = useRef<HTMLButtonElement>(null);
    useLayoutEffect(() => {
        const panel = button.current?.parentElement;
        return () => fadeOut(panel);
    }, []);
    return (
        <button
            type="button"
            className="more-close"
            ref={button}
            aria-label="Close options"
            // A controller closes it with its own button.
            data-pad-skip=""
            onClick={onClose}
        >
            {family ? (
                <PadGlyph name="menu-back" family={family} />
            ) : (
                <ExperienceIcon name="x" size={18} />
            )}
        </button>
    );
}

/** A phone without a controller has no use for the button. */
const mayPlugIn = () =>
    typeof navigator.getGamepads === "function" &&
    !!window.matchMedia?.("(pointer: fine)").matches;

/** The menu's main piece: the controller in the visitor's hands. */
function ControllerCard({
    connected,
    onClick,
}: {
    connected: boolean;
    onClick(): void;
}) {
    const held = usePadInHand();
    const family = held ?? currentFamily();
    return (
        <button
            type="button"
            className="more-controller"
            aria-label="Controller"
            data-pad-lead=""
            onClick={onClick}
        >
            <span
                className="art"
                // Our own drawing; nothing of the visitor's goes in.
                dangerouslySetInnerHTML={{ __html: padPicture(family) }}
            />
            <b>Controller</b>
            <small>
                {connected
                    ? "Choose your buttons"
                    : "Connect one, choose your buttons"}
            </small>
            {held && <PadGlyph name="menu-select" family={held} />}
        </button>
    );
}

/**
 * Oncyber's own first actions: the controller, as the menu's one big piece,
 * then what the page asks for (Settings before the rest) in large type. They
 * stand before and beside everything a world adds to its menu.
 */
export function DockMoreTop({
    items,
    close,
}: {
    items: DockMoreItem[];
    /** Closes the menu; the Controller panel takes its place. */
    close(): void;
}) {
    const connected = usePadConnected();
    const [plugs, setPlugs] = useState(false);
    useEffect(() => setPlugs(mayPlugIn()), []);
    return (
        <>
            {(connected || plugs) && (
                <ControllerCard
                    connected={connected}
                    onClick={() => {
                        close();
                        backToWorld();
                        setControllerPanelOpen(true);
                    }}
                />
            )}
            {!!items.length && (
                <div className="more-actions" data-tone="first">
                    {items.map((item) => (
                        <DockMoreAction
                            key={item.label.split(" ·")[0]}
                            {...item}
                        />
                    ))}
                </div>
            )}
        </>
    );
}

/**
 * Some of a menu's actions. `main` is what a world adds or its admins may do,
 * as plain rows and, where an item has a picture, cards; `quiet` is the small
 * print at the foot.
 */
export function DockMoreGroup({
    name,
    tone = "main",
    children,
}: {
    /** Read out, not drawn. */
    name?: string;
    tone?: "main" | "quiet";
    children: React.ReactNode;
}) {
    const id = useId();
    if (!React.Children.toArray(children).length) return null;
    return (
        <div
            className="more-actions"
            data-tone={tone}
            role={name ? "group" : undefined}
            aria-labelledby={name ? id : undefined}
        >
            {name && <h3 id={id}>{name}</h3>}
            {children}
        </div>
    );
}

/** One action of the dock's More menu. */
export function DockMoreAction({
    label,
    onClick,
    disabled = false,
}: DockMoreItem & { disabled?: boolean }) {
    const family = usePadInHand();
    // "Users list · 12": how many, more quietly.
    const [name, count] = label.split(" · ");
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
        >
            <span>
                {name}
                {count && <small>{count}</small>}
            </span>
            {family && <PadGlyph name="menu-select" family={family} />}
        </button>
    );
}

/** An action with a picture: a world's card, as on the landing. */
export function DockMoreCard({
    label,
    note,
    image,
    onClick,
}: DockMoreItem & { note?: string; image: ImageBitmap }) {
    const family = usePadInHand();
    const canvas = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        if (!canvas.current) return;
        canvas.current.width = image.width;
        canvas.current.height = image.height;
        canvas.current.getContext("2d")?.drawImage(image, 0, 0);
    }, [image]);
    return (
        <button
            type="button"
            className="more-card"
            aria-label={label}
            onClick={onClick}
        >
            <canvas ref={canvas} aria-hidden="true" />
            <span className="more-caption">
                <b>{label}</b>
                {note && <small>{note}</small>}
                {family && <PadGlyph name="menu-select" family={family} />}
            </span>
        </button>
    );
}

/** Chosen by a controller or the keyboard: solid white, as a main action. */
const chosen = css`
    &:focus-visible,
    html[data-input="gamepad"] &:focus {
        outline: none;
        border-color: transparent;
        background: ${base.color.paper};
        color: ${base.color.paperInk};
    }
`;

/**
 * The dock's More menu, made of the landing's own parts on the landing's
 * black. The controller is its one big white piece; beside it stand Oncyber's
 * own actions in large type, what the world adds as plain text, and mono small
 * print. It needs no pictures.
 */
export const DockMorePanel = styled(ExperiencePanel).attrs({
    "data-pad-plain": "",
    "data-pad-wrap": "",
} as object)`
    ${nativeUtilitySurface}
    && {
        z-index: 7;
        display: flex;
        flex-direction: column;
        width: max-content;
        padding: 0;
        overflow: hidden;
        border: 1px solid ${landing.color.line};
        border-radius: ${landing.radius.card}px;
        background: ${landing.color.canvas};
        box-shadow: ${landing.shadow.card};
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
    }
    position: absolute;
    animation: menu-in ${base.motion.enter}ms ${base.motion.ease};
    @keyframes menu-in {
        from {
            opacity: 0;
            translate: 0 4px;
        }
    }
    &::before,
    &::after {
        display: none;
    }
    ${panelIconInk}
    .pad-glyph {
        display: inline-flex;
        flex-shrink: 0;
        font-size: 24px;
    }

    .more-close {
        position: absolute;
        z-index: 2;
        top: 12px;
        right: 12px;
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        padding: 0;
        border: 0;
        border-radius: ${landing.radius.control}px;
        background: transparent;
        color: ${landing.color.ink};
        transition: background ${base.motion.fast}ms ease;
        &:hover {
            background: ${landing.color.surface};
        }
        ${chosen}
        &:focus-visible .experience-icon {
            filter: brightness(0);
        }
    }

    .more-panel-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
        min-width: 260px;
        min-height: 0;
        padding: 12px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: ${landing.color.lineStrong} transparent;
        &:has(> [data-tone="main"]) {
            width: 400px;
            max-width: 100%;
        }
        &:has(> .more-controller) {
            grid-template-columns: 296px minmax(190px, 1fr);
            column-gap: 10px;
        }
        &:has(> .more-controller):has(> [data-tone="main"]) {
            width: 704px;
        }
        > :not(.more-controller) {
            grid-column: -2;
        }
    }

    /* The controller: a paper card with the pad drawn in black. While a
       controller is in hand only what it has chosen is white, so the card
       waits its turn in the dark. */
    .more-controller {
        --card: ${landing.color.paper};
        --card-ink: ${landing.color.paperInk};
        --card-soft: ${landing.color.paperMuted};
        --card-line: transparent;
        --pad-label: ${landing.color.paper};
        --pad-body: ${landing.color.paperInk};
        --pad-plate: ${landing.color.hover};
        --pad-line: transparent;
        position: relative;
        display: grid;
        grid-row: 1 / span 9;
        align-content: end;
        min-height: 236px;
        padding: 0 18px 15px;
        overflow: hidden;
        border: 0;
        border-radius: ${landing.radius.compactCard}px;
        background: var(--card);
        box-shadow: inset 0 0 0 1px var(--card-line);
        color: var(--card-ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
        transition: background ${base.motion.fast}ms ease,
            color ${base.motion.fast}ms ease;
        html[data-input="gamepad"] &:not(:focus) {
            --card: ${landing.color.canvas};
            --card-ink: ${landing.color.ink};
            --card-soft: ${landing.color.muted};
            --card-line: ${landing.color.line};
            --pad-label: ${landing.color.ink};
            --pad-body: url(#oncyber-pad-skin);
            --pad-line: ${landing.color.muted};
        }
        &:focus-visible {
            outline: 2px solid ${landing.color.paper};
            outline-offset: 2px;
        }
        html[data-input="gamepad"] &:focus {
            outline: none;
        }
        b {
            font-size: 20px;
            font-weight: ${base.font.weight.medium};
            line-height: 1.25;
            letter-spacing: -0.02em;
        }
        small {
            color: var(--card-soft);
            font-size: ${base.font.size.md}px;
            line-height: 1.5;
        }
        > .pad-glyph {
            position: absolute;
            right: 16px;
            bottom: 18px;
        }
        &:not(:focus) > .pad-glyph {
            display: none;
        }
    }
    .more-controller .art {
        position: absolute;
        top: max(20px, calc(50% - 132px));
        left: calc(50% - 126px);
        width: 252px;
        color: var(--pad-label);
        mask-image: linear-gradient(#000 56%, transparent 92%);
        transition: translate ${base.motion.enter}ms ${base.motion.ease};
        svg {
            display: block;
            width: 100%;
            overflow: visible;
            fill: none;
            stroke: none;
        }
        .skin,
        .fill,
        [data-pad-button*="bumper"] .back,
        [data-pad-button*="trigger"] .back {
            fill: var(--pad-body);
        }
        .skin,
        .edge {
            stroke: var(--pad-line);
            stroke-width: 0.6;
        }
        .core,
        .well {
            fill: ${landing.color.canvas};
        }
        .plate {
            fill: var(--pad-plate);
        }
        .dot,
        .back {
            fill: currentColor;
            fill-opacity: 0.16;
        }
        [data-pad-button*="bumper"] .back,
        [data-pad-button*="trigger"] .back {
            fill-opacity: 1;
        }
        .rim {
            stroke: currentColor;
            stroke-opacity: 0.5;
            stroke-width: 0.5;
        }
        .mark {
            fill: currentColor;
            fill-opacity: 0.6;
        }
        [data-pad-button^="button-"] > :not(.back):not(text) {
            stroke: currentColor;
            stroke-width: 0.95;
            stroke-linecap: round;
            stroke-linejoin: round;
        }
        text {
            fill: currentColor;
            font-family: ${base.font.sans};
            font-weight: ${base.font.weight.medium};
            text-anchor: middle;
        }
    }
    .more-controller:hover .art {
        translate: 0 -3px;
    }

    .more-actions {
        display: grid;
        align-content: start;
        justify-items: start;
        min-width: 0;
    }
    .more-actions h3 {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
    }
    .more-actions > button:not(.more-card) {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        max-width: 100%;
        padding: 0 12px;
        border: 0;
        border-radius: ${landing.radius.control}px;
        background: transparent;
        color: ${landing.color.secondary};
        font: inherit;
        text-align: left;
        cursor: pointer;
        transition: color ${base.motion.fast}ms ease;
        > span:first-child {
            min-width: 0;
            overflow-wrap: anywhere;
            unicode-bidi: isolate;
        }
        > .pad-glyph {
            display: none;
        }
        &:hover:not(:disabled) {
            color: ${landing.color.ink};
        }
        &:disabled {
            opacity: 0.45;
            cursor: default;
        }
        ${chosen}
    }

    /* Settings and the page's other first actions. */
    [data-tone="first"] {
        padding-right: 48px;
    }
    [data-tone="first"] > button {
        min-height: 42px;
        color: ${landing.color.ink} !important;
        font-size: 22px !important;
        font-weight: ${base.font.weight.medium} !important;
        letter-spacing: -0.02em;
        small {
            margin-left: 9px;
            color: ${landing.color.muted};
            font-size: ${base.font.size.body}px;
            font-weight: ${base.font.weight.regular};
            letter-spacing: 0;
        }
    }

    /* What the world adds. */
    [data-tone="main"] {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        padding-top: 4px;
    }
    [data-tone="main"] > button:not(.more-card) {
        min-height: 38px;
        font-size: 15px;
        line-height: 1.35;
    }

    /* Small print, as under the buttons of the About page. */
    [data-tone="quiet"] {
        display: flex;
        flex-wrap: wrap;
        align-self: end;
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid ${landing.color.line};
    }
    [data-tone="quiet"] > button:not(.more-card) {
        min-height: 34px;
        color: ${landing.color.muted};
        font: ${base.font.size.xs}px / 1.35 ${base.font.mono};
        white-space: nowrap;
    }

    /* An item with a picture: two to a row, one alone across it. */
    .more-card {
        display: flex;
        flex-direction: column;
        justify-self: stretch;
        height: 132px;
        margin: 4px;
        padding: 0;
        overflow: hidden;
        border: 0;
        border-radius: ${landing.radius.control}px;
        background: ${landing.color.paper};
        color: ${landing.color.paperInk};
        font: inherit;
        text-align: left;
        cursor: pointer;
        &:nth-of-type(odd):not(:has(+ .more-card)) {
            grid-column: 1 / -1;
        }
        & + button:not(.more-card) {
            grid-column-start: 1;
        }
        canvas {
            display: block;
            flex: 1;
            width: 100%;
            min-height: 0;
            object-fit: cover;
        }
        &:focus-visible,
        html[data-input="gamepad"] &:focus {
            outline: 2px solid ${landing.color.paper};
            outline-offset: 2px;
        }
        &:not(:focus) .pad-glyph {
            display: none;
        }
    }
    .more-caption {
        position: relative;
        display: grid;
        flex-shrink: 0;
        padding: 7px 12px 8px;
        b {
            overflow: hidden;
            font-size: ${base.font.size.md}px;
            font-weight: ${base.font.weight.medium};
            line-height: 1.4;
            text-overflow: ellipsis;
            white-space: nowrap;
            unicode-bidi: isolate;
        }
        small {
            color: ${landing.color.paperMuted};
            font-size: ${base.font.size.sm}px;
            line-height: 1.4;
        }
        .pad-glyph {
            position: absolute;
            top: calc(50% - 12px);
            right: 10px;
        }
    }

    @media (max-width: 720px) {
        && {
            ${mobileDockPanelLayout}
            max-height: calc(
                100dvh - max(80px, env(safe-area-inset-bottom) + 68px) -
                    max(76px, env(safe-area-inset-top) + 60px)
            );
            border-radius: ${landing.radius.card}px;
        }
        ${mobileDockPanelMotion}
        .more-panel-body:nth-child(n) {
            grid-template-columns: minmax(0, 1fr);
            width: auto;
        }
        .more-controller {
            grid-row: auto;
            min-height: 200px;
            margin-bottom: 8px;
        }
        .more-controller .art {
            top: 16px;
            left: calc(50% - 98px);
            width: 196px;
            mask-image: linear-gradient(#000 48%, transparent 80%);
        }
        .more-actions > button:not(.more-card) {
            min-height: 44px;
        }
        [data-tone="quiet"] {
            justify-content: space-between;
        }
        [data-tone="quiet"] > button:not(.more-card) {
            padding: 0 6px;
        }
        /* Over the card the cross is drawn in the card's ink. */
        &:has(.more-controller) .more-close {
            top: 16px;
            right: 16px;
            img {
                filter: brightness(0);
            }
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
        .art {
            transition: none;
        }
    }
`;
