import { useCallback, type MutableRefObject, type Ref } from "react";
import { css } from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { touchGlass } from "./glassTouch";

const { clear } = lobby;

/** A part that has no glass of its own for now. */
export const noGlass = css`
    background: none;
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
`;

/**
 * The same glass with a tint in it, where what is behind can't be softened:
 * for what stands on or in a part of clear glass (its label, its cross).
 */
export const tintedGlass = css`
    border: 0;
    background: ${clear.plain};
    box-shadow: ${clear.rim};
    text-shadow: ${clear.textShadow};
`;

/** The rim alone, of a part that is filled all over. */
const rimOnly = css`
    padding: ${clear.light.rim}px;
    mask: linear-gradient(${base.color.black} 0 0) content-box exclude,
        linear-gradient(${base.color.black} 0 0);
`;

/**
 * The light that ./glassTouch puts in the glass under a pointer: a small
 * one at the pointer, gathered again along the far side, as a drop does with
 * it. Both are strongest in the rim.
 */
const light = css`
    > .glass-light {
        &,
        &::before,
        &::after {
            position: absolute;
            inset: 0;
            border-radius: inherit;
            pointer-events: none;
        }
        /* Under what is written on it. */
        z-index: -1;
        opacity: var(--lit, 0);
        &::before,
        &::after {
            content: "";
            --there: circle calc(var(--light, 48px) * 0.7) at
                var(--light-x, 50%) var(--light-y, 50%);
            --across: circle calc(var(--light, 48px) * 0.8) at
                calc(100% - var(--light-x, 50%))
                calc(100% - var(--light-y, 50%));
        }
        &::before {
            background: radial-gradient(var(--there), ${clear.light.near});
            box-shadow: inset calc(var(--side-x, 0) * ${clear.light.deep}px)
                calc(var(--side-y, 0) * ${clear.light.deep}px)
                ${clear.light.far};
        }
        &::after {
            ${rimOnly}
            background: radial-gradient(var(--there), ${clear.light.rimNear}),
                radial-gradient(var(--across), ${clear.light.rimFar});
        }
    }
`;

/**
 * Clear glass over a moving world (`lobby.clear`): the chat, the menu's
 * button and what stands beside it. What is behind it shows through, soft
 * and a little darker, so white words read over a white wall too. Only for
 * small parts, since a browser does this again on every frame.
 *
 * On a phone, and for whoever asked for less of this, a tint does it. The
 * wearer has a `position`, for the light in it.
 */
export const clearGlass = css`
    isolation: isolate;
    ${light}
    border: 0;
    background: ${clear.fill};
    box-shadow: ${clear.rim};
    text-shadow: ${clear.textShadow};
    -webkit-backdrop-filter: ${clear.see};
    backdrop-filter: var(--bend, ${clear.see});
    &:is(html[data-lean-ui] *) {
        background: ${clear.plain};
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
    }
    @media (prefers-reduced-transparency: reduce), (pointer: coarse) {
        background: ${clear.plain};
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
    }
`;

/*
 * The rim of real glass also bends what is behind it. A picture tells the
 * browser how far each point reaches for what it shows, and only fits the
 * size it was drawn for. Chromium alone can use one on what is behind an
 * element; everywhere else the glass is the plain blur above.
 */

/** A part that changes its width keeps the plain blur until it is still. */
const STILL_MS = 70;
/** The browser has read the picture by then. */
const READ_MS = 50;
/** Taller than this it is a panel, not a button or a bar. */
const TALLEST = 64;

/** How far the rim reaches, in heights, and how soft what is behind gets. */
const BEND = 0.9;
const BLUR = 2;
/**
 * Under a pointer the glass clears up and bends more, and not every color
 * alike, as at the edge of a prism: red, green and blue.
 */
const LIT_BEND = [1.32, 1.46, 1.6];
const LIT_BLUR = 0.6;

type Worn = {
    /** Its lens, once that is on. */
    id?: string;
    timer?: ReturnType<typeof setTimeout>;
};
const glasses = new WeakMap<Element, Worn>();
const wearers = new Map<string, number>();
let defs: SVGSVGElement | undefined;
let sizes: ResizeObserver | undefined;

const canBend = () =>
    typeof ResizeObserver === "function" &&
    /Chrome\//.test(navigator.userAgent) &&
    !matchMedia("(pointer: coarse)").matches;

/**
 * How far a pill's rim reaches, as a picture: red to the side, green up and
 * down, the middle grey for "straight through".
 */
function reach(w: number, h: number) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const pen = canvas.getContext("2d");
    if (!pen) return undefined;
    const picture = pen.createImageData(w, h);
    const radius = h / 2;
    const band = h * 0.42;
    for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
            const x = i + 0.5 - w / 2;
            const y = j + 0.5 - h / 2;
            const dx = Math.abs(x) - (w / 2 - radius);
            const dy = Math.abs(y) - (h / 2 - radius);
            const far = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
            const edge = Math.min(Math.max(dx, dy), 0) + far - radius;
            const bend = Math.min(Math.max(1 + edge / band, 0), 1) ** 3;
            const round = dx > 0 && dy > 0;
            const side = round ? dx / far : dx > dy ? 1 : 0;
            const up = round ? dy / far : dx > dy ? 0 : 1;
            picture.data.set(
                [
                    128 - side * Math.sign(x) * bend * 127,
                    128 - up * Math.sign(y) * bend * 127,
                    128,
                    255,
                ],
                (j * w + i) * 4
            );
        }
    pen.putImageData(picture, 0, 0);
    return canvas.toDataURL();
}

/** The filter for one size. Everything of that size shares it. */
function lens(w: number, h: number) {
    const id = `glass-${w}-${h}`;
    if (wearers.has(id)) return id;
    const picture = reach(w, h);
    if (!picture) return undefined;
    if (!defs?.isConnected) {
        defs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        defs.setAttribute("aria-hidden", "true");
        defs.setAttribute("width", "0");
        defs.setAttribute("height", "0");
        defs.style.position = "absolute";
        document.body.append(defs);
    }
    const tones = ["R", "G", "B"]
        .map((c) => `<feFunc${c} type="table" tableValues="${clear.tones}"/>`)
        .join("");
    const bend = `<feDisplacementMap in="soft" in2="reach" scale="${
        h * BEND
    }" xChannelSelector="R" yChannelSelector="G"/>`;
    const apart = ["1 0 0", "0 1 0", "0 0 1"].map((color, i) => {
        const row = (at: number) => (i === at ? `${color} 0 0` : "0 0 0 0 0");
        return `${bend}<feColorMatrix values="${row(0)} ${row(1)} ${row(
            2
        )} 0 0 0 1 0" result="color-${i}"/>`;
    });
    const filter = (name: string, parts: string) =>
        `<filter id="${name}" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB">` +
        `<feImage href="${picture}" x="0" y="0" width="${w}" height="${h}" result="reach"/>` +
        `<feGaussianBlur in="SourceGraphic" stdDeviation="${BLUR}" result="soft"/>` +
        `${parts}<feComponentTransfer>${tones}</feComponentTransfer></filter>`;
    defs.insertAdjacentHTML(
        "beforeend",
        filter(id, bend) +
            filter(
                litLens(id),
                `${apart.join(
                    ""
                )}<feBlend in="color-0" in2="color-1" mode="screen" result="two"/>` +
                    `<feBlend in="two" in2="color-2" mode="screen"/>`
            )
    );
    return id;
}
const litLens = (id: string) => `${id}-lit`;
const wear = (node: HTMLElement, id: string) =>
    node.style.setProperty("--bend", `url(#${id}) ${clear.bent}`);

/** What a pointer does to the lens, from 0 to 1 (./glassTouch). */
function bendMore(node: HTMLElement, lit: number) {
    const id = glasses.get(node)?.id;
    if (!id || !node.style.getPropertyValue("--bend")) return;
    if (!lit) return wear(node, id);
    const lens = document.getElementById(litLens(id));
    lens?.querySelector("feGaussianBlur")?.setAttribute(
        "stdDeviation",
        String(BLUR + (LIT_BLUR - BLUR) * lit)
    );
    lens?.querySelectorAll("feDisplacementMap").forEach((map, i) =>
        map.setAttribute(
            "scale",
            String(node.offsetHeight * (BEND + (LIT_BEND[i] - BEND) * lit))
        )
    );
    wear(node, litLens(id));
}

function takeOff(node: HTMLElement, worn: Worn) {
    clearTimeout(worn.timer);
    node.style.removeProperty("--bend");
    const { id } = worn;
    worn.id = undefined;
    if (!id) return;
    const left = (wearers.get(id) ?? 1) - 1;
    if (left) return void wearers.set(id, left);
    wearers.delete(id);
    document.getElementById(id)?.remove();
    document.getElementById(litLens(id))?.remove();
}

function fit(node: HTMLElement) {
    const worn = glasses.get(node);
    takeOff(node, worn);
    worn.timer = setTimeout(() => {
        const { offsetWidth: w, offsetHeight: h } = node;
        if (!w || !h || h > TALLEST) return;
        worn.id = lens(w, h);
        if (!worn.id) return;
        wearers.set(worn.id, (wearers.get(worn.id) ?? 0) + 1);
        worn.timer = setTimeout(() => wear(node, worn.id), READ_MS);
    }, STILL_MS);
}

/**
 * For the `ref` of an element with `clearGlass`: its rim bends what is
 * behind it, and the glass answers a pointer (./glassTouch).
 */
export function bendGlass(node: HTMLElement | null) {
    if (node) touchGlass(node, bendMore);
    if (!node || glasses.has(node) || !canBend()) return;
    glasses.set(node, {});
    // Also tells when a part leaves the page: it has no size then.
    sizes ??= new ResizeObserver((list) => {
        for (const { target } of list) fit(target as HTMLElement);
    });
    sizes.observe(node);
}

/** The same for an element that has a ref already. */
export function useBentGlass<T extends HTMLElement>(ref?: Ref<T>) {
    return useCallback(
        (node: T | null) => {
            bendGlass(node);
            if (typeof ref === "function") ref(node);
            else if (ref) (ref as MutableRefObject<T | null>).current = node;
        },
        [ref]
    );
}
