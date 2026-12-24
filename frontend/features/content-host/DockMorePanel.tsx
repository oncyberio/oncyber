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
import { actionButton, outlineAction } from "@styles/brand";
import { moveMenuFocus } from "@features/games/interface/gameControls";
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

/**
 * Oncyber's own first actions: the controller, then what the page asks for
 * (Settings before the rest). They stand still above everything a world adds
 * to its menu, which can never push them down or out of sight.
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
    const controller = connected || plugs;
    if (!controller && !items.length) return null;
    return (
        <div className="more-actions" data-tone="first">
            {controller && (
                <DockMoreAction
                    label="Controller"
                    onClick={() => {
                        close();
                        backToWorld();
                        setControllerPanelOpen(true);
                    }}
                />
            )}
            {items.map((item) => (
                <DockMoreAction key={item.label.split(" ·")[0]} {...item} />
            ))}
        </div>
    );
}

/**
 * Some of a menu's actions. `main` is what a world adds, as plain rows and
 * picture cards; `plain` is a row of outlined buttons; `quiet` is the small
 * print at the foot.
 */
export function DockMoreGroup({
    name,
    tone = "plain",
    children,
}: {
    /** Read out, not drawn. */
    name?: string;
    tone?: "main" | "plain" | "quiet";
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
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
        >
            <span>{label}</span>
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

const rowSize = 42;

/**
 * The dock's More menu, made of the landing's own parts on the landing's
 * black: Oncyber's own buttons across the top, a picture card and plain rows
 * for what the world adds, and mono small print at the foot. Only the middle
 * scrolls.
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
        display: flex;
        flex-direction: column;
        min-height: 0;
    }
    .more-actions {
        display: flex;
        flex-shrink: 0;
        flex-wrap: wrap;
        gap: 8px;
        min-width: 0;
        padding: 12px;
    }
    [data-tone="first"] {
        padding-right: 64px;
    }
    .more-actions + .more-actions {
        border-top: 1px solid ${landing.color.line};
    }
    .more-actions h3 {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
    }
    .more-actions > button > .pad-glyph {
        display: none;
    }

    /* The outlined buttons, as beside the landing's title. */
    [data-tone="first"] > button,
    [data-tone="plain"] > button {
        ${actionButton}
        ${outlineAction}
        ${chosen}
    }

    /* Small print, as under the buttons of the About page. */
    [data-tone="quiet"] {
        gap: 0;
        padding: 5px 12px;
    }
    [data-tone="quiet"] > button {
        min-height: 40px;
        padding: 0 9px;
        border: 0;
        border-radius: ${landing.radius.inset}px;
        background: transparent;
        color: ${landing.color.muted};
        font: ${base.font.size.xs}px / 1.35 ${base.font.mono};
        white-space: nowrap;
        cursor: pointer;
        transition: color ${base.motion.fast}ms ease;
        &:hover {
            color: ${landing.color.ink};
        }
        ${chosen}
    }

    /* What the world adds. */
    .more-panel-body:has(> [data-tone="main"]) {
        width: 640px;
        max-width: 100%;
    }
    [data-tone="main"] {
        display: grid;
        flex-shrink: 1;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0 8px;
        min-height: ${rowSize + 24}px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: ${landing.color.lineStrong} transparent;
    }
    [data-tone="main"] > button:not(.more-card) {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-width: 0;
        min-height: ${rowSize}px;
        padding: 6px 14px;
        border: 0;
        border-radius: ${landing.radius.control}px;
        background: transparent;
        color: ${landing.color.secondary};
        font: 15px/1.35 inherit;
        font-family: inherit;
        text-align: left;
        cursor: pointer;
        transition: background ${base.motion.fast}ms ease,
            color ${base.motion.fast}ms ease;
        > span:first-child {
            min-width: 0;
            overflow-wrap: anywhere;
            unicode-bidi: isolate;
        }
        &:hover:not(:disabled),
        &:focus-visible,
        html[data-input="gamepad"] &:focus {
            outline: none;
            background: ${landing.color.surface};
            color: ${landing.color.ink};
        }
        &:disabled {
            opacity: 0.45;
            cursor: default;
        }
        html[data-input="gamepad"] &:focus > .pad-glyph {
            display: inline-flex;
        }
    }

    .more-card {
        display: flex;
        flex-direction: column;
        min-width: 0;
        padding: 0;
        overflow: hidden;
        border: 0;
        border-radius: ${landing.radius.compactCard}px;
        background: ${landing.color.paper};
        color: ${landing.color.paperInk};
        font: inherit;
        text-align: left;
        cursor: pointer;
        canvas {
            display: block;
            flex: 1;
            width: 100%;
            min-height: 0;
            object-fit: cover;
            transition: filter ${base.motion.standard}ms ease;
        }
        &:hover canvas {
            filter: brightness(1.06);
        }
        &:focus-visible,
        html[data-input="gamepad"] &:focus {
            outline: 2px solid ${landing.color.paper};
            outline-offset: 2px;
        }
        .pad-glyph {
            display: none;
        }
        html[data-input="gamepad"] &:focus .pad-glyph {
            display: inline-flex;
        }
    }
    .more-caption {
        position: relative;
        display: grid;
        flex-shrink: 0;
        align-content: center;
        min-height: 58px;
        padding: 9px 16px;
        b {
            overflow: hidden;
            font-size: ${base.font.size.body}px;
            font-weight: ${base.font.weight.medium};
            line-height: 1.4;
            letter-spacing: -0.01em;
            text-overflow: ellipsis;
            white-space: nowrap;
            unicode-bidi: isolate;
        }
        small {
            color: ${landing.color.paperMuted};
            font-size: ${base.font.size.sm}px;
            line-height: 1.5;
        }
        .pad-glyph {
            position: absolute;
            top: calc(50% - 12px);
            right: 14px;
        }
    }
    /* One card: beside the rows, as tall as they are. */
    [data-tone="main"]:has(> .more-card) {
        grid-template-columns: 300px minmax(0, 1fr);
        grid-auto-rows: ${rowSize}px;
        gap: 0 16px;
    }
    [data-tone="main"] > .more-card {
        grid-column: 1;
        grid-row: 1 / span 5;
    }
    [data-tone="main"]:has(> .more-card) > button:not(.more-card) {
        grid-column: 2;
    }
    /* More of them: side by side, and the rows under them. */
    [data-tone="main"]:has(> .more-card ~ .more-card) {
        grid-template-columns: repeat(6, minmax(0, 1fr));
        grid-auto-rows: auto;
        gap: 8px;
        > button.more-card {
            grid-column: auto / span 2;
            grid-row: auto;
            height: 168px;
        }
        /* Two at the end share the width that three would have. */
        > button.more-card:nth-last-child(1 of .more-card):nth-of-type(3n + 2),
        > button.more-card:nth-last-child(2 of .more-card):nth-of-type(3n + 1) {
            grid-column: auto / span 3;
        }
        > button:not(.more-card) {
            grid-column: auto / span 2;
        }
        > .more-card + button:not(.more-card) {
            grid-column: 1 / span 2;
        }
    }

    @media (max-width: 680px) {
        && {
            ${mobileDockPanelLayout}
            max-height: calc(
                100dvh - max(80px, env(safe-area-inset-bottom) + 68px) -
                    max(76px, env(safe-area-inset-top) + 60px)
            );
            border-radius: ${landing.radius.card}px;
        }
        ${mobileDockPanelMotion}
        .more-panel-body:has(> [data-tone="main"]) {
            width: auto;
        }
        [data-tone="quiet"] {
            justify-content: space-between;
        }
        [data-tone="quiet"] > button {
            padding: 0 5px;
        }
        [data-tone="main"],
        [data-tone="main"]:has(> .more-card) {
            grid-template-columns: minmax(0, 1fr);
            grid-auto-rows: auto;
            > .more-card {
                grid-row: auto;
                height: 168px;
                margin-bottom: 6px;
            }
            > button:not(.more-card) {
                grid-column: 1;
            }
        }
        [data-tone="main"]:has(> .more-card ~ .more-card) {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            > button.more-card {
                grid-column: auto;
                margin: 0;
            }
            > button.more-card:nth-of-type(odd):not(:has(+ .more-card)),
            > button:not(.more-card) {
                grid-column: 1 / -1;
            }
        }
    }
    /* A phone on its side: only Oncyber's own buttons hold still. */
    @media (max-height: 500px) {
        .more-panel-body {
            overflow-y: auto;
            overscroll-behavior: contain;
        }
        [data-tone="first"] {
            position: sticky;
            z-index: 1;
            top: 0;
            background: ${landing.color.canvas};
        }
        [data-tone="main"] {
            flex-shrink: 0;
            overflow: visible;
        }
        [data-tone="main"]:has(> .more-card) {
            grid-auto-rows: 36px;
            > button {
                min-height: 36px;
            }
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;
