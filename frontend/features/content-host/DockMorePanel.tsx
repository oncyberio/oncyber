import React, {
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import styled, { css } from "styled-components";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { nativeChatBottom } from "./experienceChrome";
import {
    mobileDockPanelLayout,
    mobileDockPanelMotion,
    panelIconInk,
} from "@features/lobby/lobbyPanelStyles";
import { moveMenuFocus } from "@features/games/interface/gameControls";
import { currentFamily } from "../../../games/runtime/src/pad";
import { moveFocus, type Direction } from "../../../games/runtime/src/padMenu";
import { backToWorld, wrapFocus } from "@features/controller/pagePad";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import { usePadConnected } from "@features/controller/usePadConnected";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import { dockSurface } from "./dockPanelStyles";
import { nativeUtilitySurface } from "./NativeVisitorPanel";
import { ExperienceIcon, ExperiencePanel } from "./ExperienceShell";

type Art = "gear" | "people" | "avatar" | "flash" | "pad" | "dual";
export interface DockMoreItem {
    art?: Art;
    label: string;
    onClick(): void;
}

/** The count and the list of available actions can change while a panel is open. */
export function useMoreFocus(open: boolean, panelId: string) {
    const target = useRef<string>();
    useEffect(() => {
        if (!open || !target.current) return;
        const buttons = document
            .getElementById(panelId)
            ?.querySelectorAll<HTMLButtonElement>(
                ".more-panel-body button:enabled"
            );
        const match = Array.from(buttons || []).find(
            (button) =>
                button.getAttribute("aria-label")?.split(" · ")[0] ===
                target.current
        );
        const button = match || buttons?.[0];
        button?.focus({ preventScroll: true });
        button?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        target.current = undefined;
    }, [open, panelId]);
    return (name: string) => {
        target.current = name;
    };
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
        <>
            <h2 className="more-title">More</h2>
            <div
                className="more-panel-body"
                onKeyDown={(event) => {
                    const direction = ARROWS[event.key];
                    if (direction) {
                        event.preventDefault();
                        if (!moveFocus(event.currentTarget, direction))
                            wrapFocus(
                                event.currentTarget.parentElement,
                                direction
                            );
                    } else moveMenuFocus(event);
                }}
            >
                {children}
            </div>
        </>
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
        // Phone buttons share the row. Its height can change while More is open.
        const dock = panel?.parentElement?.querySelector<HTMLElement>(
            ":scope > .experience-dock, :scope > .lobby-dock"
        );
        if (!panel || !dock || typeof ResizeObserver === "undefined")
            return () => fadeOut(panel);
        const observer = new ResizeObserver(([entry]) => {
            panel.style.setProperty(
                "--more-dock-height",
                `${entry.contentRect.height}px`
            );
        });
        observer.observe(dock);
        return () => {
            observer.disconnect();
            fadeOut(panel);
        };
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

/** The controller stays first in the focus order when it is available. */
export function DockMoreTop({
    items,
    close,
}: {
    items: DockMoreItem[];
    close(): void;
}) {
    const glass = "more-glass-" + useId().replace(/:/g, "");
    const connected = usePadConnected();
    const [plugs, setPlugs] = useState(false);
    const held = usePadInHand();
    useEffect(() => setPlugs(mayPlugIn()), []);
    const controller = connected || plugs;
    if (!controller && !items.length) return null;
    return (
        <div
            className="more-actions"
            data-tone="first"
            style={
                { "--more-glass": `url("#${glass}")` } as React.CSSProperties
            }
        >
            {/* Let midtones show the tile through, keeping bright rims and dark buttons. */}
            <svg
                aria-hidden="true"
                width="0"
                height="0"
                style={{ position: "absolute" }}
            >
                <filter id={glass} colorInterpolationFilters="sRGB">
                    <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  .23 .6 .17 0 0" />
                    <feComponentTransfer>
                        <feFuncA
                            type="table"
                            tableValues=".95 .75 .53 .44 .38 .39 .4 .48 .6 .78 1"
                        />
                    </feComponentTransfer>
                    <feComposite in2="SourceGraphic" operator="in" />
                </filter>
            </svg>
            {controller && (
                <DockMoreAction
                    label="Controller"
                    art={
                        (held ?? currentFamily()) === "playstation"
                            ? "dual"
                            : "pad"
                    }
                    hint={
                        connected
                            ? "Choose your buttons"
                            : "Connect a controller"
                    }
                    onClick={() => {
                        close();
                        backToWorld();
                        setControllerPanelOpen(true, "more");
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

/** A trusted host action may add a local illustration or utility icon.
 * A world's own labels never decide which host action a button represents. */
export function DockMoreAction({
    label,
    onClick,
    art,
    icon,
    hint,
    disabled = false,
}: DockMoreItem & { icon?: string; hint?: string; disabled?: boolean }) {
    const family = usePadInHand();
    const [name, count] = label.split(" · ");
    const controller = art === "pad" || art === "dual";
    return (
        <button
            type="button"
            aria-label={label}
            title={hint}
            disabled={disabled}
            data-pad-lead={controller ? "" : undefined}
            onClick={onClick}
        >
            {art && (
                <img
                    className="more-art"
                    data-art={art}
                    alt=""
                    src={`/icons/dock-more/${art}.webp`}
                    draggable={false}
                />
            )}
            {icon && <ExperienceIcon name={icon} size={16} />}
            <span className="more-label">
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

/** The shelf and the game's own cards share the same inset focus ring.
 * Outlines stay inside the scroll gutter, including in phone landscape. */
const tile = css`
    position: relative;
    border: 0;
    border-radius: ${landing.radius.compactCard}px;
    background: radial-gradient(
            ellipse at 48% 0%,
            ${base.color.line.soft},
            transparent 80%
        ),
        linear-gradient(150deg, ${landing.color.hover}, ${landing.color.panel});
    box-shadow: inset 0 1px 0 ${base.color.line.soft},
        inset 0 0 0 1px ${base.color.line.subtle};
    transition: box-shadow ${base.motion.fast}ms,
        transform ${base.motion.enter}ms ${base.motion.ease};
    &:focus-visible,
    html[data-input="gamepad"] &:focus {
        outline: ${base.focus.width}px solid ${landing.color.paper};
        outline-offset: ${base.focus.offset}px;
        box-shadow: 0 0 18px ${base.color.line.strong},
            inset 0 0 0 1px ${base.color.line.strong};
    }
    &:active:not(:disabled) {
        transform: scale(0.97);
    }
    > .pad-glyph,
    .more-caption > .pad-glyph {
        position: absolute;
        top: 10px;
        right: 10px;
        font-size: 20px;
        pointer-events: none;
    }
    &:not(:focus) .pad-glyph {
        display: none;
    }
`;

const selection = css`
    @media (hover: hover) {
        &:hover:not(:disabled) {
            background: ${base.color.line.subtle};
            color: ${landing.color.ink};
        }
    }
    &:focus-visible,
    html[data-input="gamepad"] &:focus {
        outline: none;
        background: ${landing.color.paper};
        color: ${landing.color.paperInk};
        .more-label small {
            color: inherit;
            background: color-mix(in srgb, currentColor 10%, transparent);
        }
        .experience-icon {
            filter: brightness(0);
        }
    }
`;

export const DockMorePanel = styled(ExperiencePanel).attrs({
    "data-pad-plain": "",
    "data-pad-wrap": "",
} as object)`
    ${nativeUtilitySurface}
    && {
        z-index: 7;
        display: flex;
        flex-direction: column;
        width: 460px;
        --more-bottom: calc(
            ${nativeChatBottom} +
                var(--more-dock-height, ${lobby.control.size}px) +
                var(--dock-label-gap, 12px)
        );
        bottom: var(--more-bottom);
        max-height: calc(
            100dvh - max(96px, env(safe-area-inset-bottom) + 88px) -
                env(safe-area-inset-top)
        );
        padding: 0;
        overflow: hidden;
        ${dockSurface}
    }
    position: absolute;
    ${panelIconInk}
    .pad-glyph {
        display: inline-flex;
        flex-shrink: 0;
        font-size: 22px;
    }
    .more-title {
        flex: none;
        margin: 0;
        padding: 0 54px 0 18px;
        height: 44px;
        display: flex;
        align-items: center;
        font-size: 17px;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.025em;
    }
    .more-close {
        position: absolute;
        z-index: 2;
        top: 2px;
        right: 6px;
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        color: inherit;
        background: transparent;
        transition: background ${base.motion.fast}ms;
        ${selection}
    }
    .more-panel-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
        gap: 10px;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: ${landing.color.lineStrong} transparent;
        padding: 4px 14px 12px;
        scroll-padding-block: 8px;
    }
    .more-actions {
        display: grid;
        gap: 8px;
        min-width: 0;
        > h3 {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
        }
        > button {
            display: flex;
            align-items: center;
            min-width: 0;
            justify-content: center;
            color: inherit;
            font: inherit;
            font-size: ${base.font.size.body}px;
            line-height: 1.3;
            cursor: pointer;
            &:disabled {
                opacity: 0.45;
                cursor: default;
            }
        }
    }
    .more-label {
        min-width: 0;
        overflow-wrap: anywhere;
        unicode-bidi: isolate;
        small {
            display: inline-grid;
            place-items: center;
            vertical-align: middle;
            padding: 1px 6px;
            min-width: 21px;
            min-height: 21px;
            background: ${base.color.line.soft};
            border-radius: 99px;
            margin: -2px 0 0 7px;
            color: ${landing.color.secondary};
            font-size: ${base.font.size.sm}px;
            font-weight: ${base.font.weight.regular};
            font-variant-numeric: tabular-nums;
        }
    }
    [data-tone="first"] {
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        > button {
            ${tile}
            background:radial-gradient(ellipse at 48% 0%,${base.color.line
                .soft}, transparent 80%),linear-gradient(150deg,${base.color
                .line.subtle},${base.color.line.faint});
            flex-direction: column;
            gap: 3px;
            padding: 7px 4px 10px;
            font-size: ${base.font.size.body}px;
            font-weight: ${base.font.weight.medium};
            letter-spacing: -0.017em;
            text-align: center;
            @media (hover: hover) {
                &:hover:not(:disabled) {
                    box-shadow: inset 0 0 0 1px ${base.color.line.hover},
                        0 5px 20px ${landing.sidebar.shadow};
                }
                &:hover .more-art {
                    opacity: 1;
                    transform: translateY(-3px) scale(1.06);
                }
            }
            &:focus-visible .more-art,
            html[data-input="gamepad"] &:focus .more-art {
                opacity: 1;
                transform: translateY(-3px) scale(1.06);
            }
        }
    }
    .more-art {
        display: block;
        width: 100%;
        height: 72px;
        object-fit: contain;
        user-select: none;
        opacity: 0.84;
        filter: var(--more-glass)
            drop-shadow(0 4px 7px ${landing.sidebar.shade});
        transition: transform ${base.motion.enter}ms ${base.motion.ease},
            opacity ${base.motion.standard}ms ease;
    }
    .more-art:not([data-art="pad"]):not([data-art="dual"]) {
        padding: 5px 0;
    }

    [data-tone="main"] {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px 8px;
    }
    [data-tone="main"] > button:not(.more-card),
    [data-tone="quiet"] > button {
        border: 0;
        background: transparent;
        border-radius: ${landing.radius.control}px;
        transition: background ${base.motion.fast}ms,
            color ${base.motion.fast}ms;
        gap: 8px;
        &:not(:focus) .pad-glyph {
            display: none;
        }
        ${selection}
    }
    [data-tone="main"] > button:not(.more-card) {
        justify-content: space-between;
        min-height: 40px;
        padding: 8px 11px;
        background-color: ${base.color.line.faint};
        text-align: left;
        &:nth-child(odd of button:not(.more-card)):last-child {
            grid-column: 1/-1;
        }
    }
    [data-tone="main"] > button:has(.experience-icon) {
        .more-label {
            flex: 1;
        }
        .experience-icon {
            flex: none;
        }
        &:focus:has(.pad-glyph) .experience-icon {
            display: none;
        }
    }
    [data-tone="quiet"] {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 2px;
        flex-wrap: wrap;
        padding-top: 6px;
        border-top: 1px solid ${landing.color.lineStrong};
        margin-bottom: -8px;
        > button {
            min-height: 40px;
            padding: 6px;
            gap: 6px;
            color: ${landing.color.secondary};
            font-size: ${base.font.size.md}px;
            .experience-icon {
                display: block;
                flex-shrink: 0;
            }
            .pad-glyph {
                font-size: 16px;
            }
            &:focus:has(.pad-glyph) .experience-icon {
                display: none;
            }
        }
    }
    .more-card {
        ${tile}
        min-height:112px;
        padding: 0;
        text-align: left;
        overflow: hidden;
        &:nth-of-type(odd):not(:has(+ .more-card)) {
            grid-column: 1/-1;
        }
        canvas {
            position: absolute;
            inset: 0;
            display: block;
            object-fit: cover;
            width: 100%;
            height: 100%;
        }
        .more-caption {
            z-index: 1;
            align-self: stretch;
            width: 100%;
            display: flex;
            flex-direction: column;
            justify-content: end;
            padding: 14px;
            color: ${base.color.white};
            background: linear-gradient(
                transparent,
                ${landing.sidebar.shade} 40%,
                ${landing.color.canvas}
            );
        }
        b {
            font-weight: ${base.font.weight.medium};
        }
        small {
            font-size: ${base.font.size.md}px;
        }
    }
    @media (max-width: 680px) {
        && {
            ${mobileDockPanelLayout}
            --more-dock-height: ${lobby.control.dockTouchSize}px;
            bottom: var(--more-bottom);
            max-width: 460px;
            margin-inline: auto;
            max-height: calc(
                100dvh - var(--more-bottom) -
                    max(76px, env(safe-area-inset-top) + 60px)
            );
            border-radius: ${landing.radius.card}px;
        }
        ${mobileDockPanelMotion}
        .more-actions > button {
            min-height: 44px;
        }
        .more-art {
            height: clamp(56px, 17vw, 72px);
        }
        [data-tone="quiet"] {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 2px;
            > button {
                justify-content: flex-start;
                text-align: left;
                padding: 6px 9px;
            }
            &:has(> button:nth-child(3)) {
                grid-auto-flow: column;
                grid-template-columns: none;
                grid-auto-columns: minmax(0, 1fr);
                > button {
                    flex-direction: column;
                    padding-inline: 3px;
                    gap: 5px;
                    justify-content: center;
                    text-align: center;
                    font-size: ${base.font.size.md}px;
                }
            }
        }
        [data-tone="main"] > button:not(.more-card) {
            min-height: 44px;
            font-size: ${base.font.size.body}px;
        }
    }
    @media (max-width: 360px) {
        [data-tone="quiet"]:has(> button:nth-child(4)) {
            grid-auto-flow: row;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            > button {
                flex-direction: row;
                justify-content: flex-start;
                padding-inline: 6px;
            }
        }
    }
    @media (max-width: 480px) {
        [data-tone="first"]:has(> button:nth-child(3)) {
            gap: 8px;
            > button {
                font-size: ${base.font.size.md}px;
                padding-inline: 3px;
            }
            .more-art {
                height: clamp(48px, 14vw, 64px);
            }
            .pad-glyph {
                top: 4px;
                right: 4px;
                font-size: 16px;
            }
            .more-label small {
                padding: 0 4px;
                margin-left: 3px;
                min-height: 18px;
                min-width: 18px;
            }
        }
    }
    @media (max-height: 500px) {
        .more-art {
            height: 60px;
        }
        [data-tone="first"] > button {
            padding-block: 4px 9px;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        &,
        .more-art,
        .more-close,
        .more-actions > button {
            transition: none !important;
            animation: none !important;
        }
        .more-actions > button,
        .more-art {
            transform: none !important;
        }
    }
`;
