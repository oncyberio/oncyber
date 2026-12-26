import { useEffect, useRef, type CSSProperties } from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import { drawScreen, portraitStage, screenSize, wallGeometry } from "./display";
import { createCoverWall, type CoverWall } from "./coverWall";
import { paintedCovers } from "./travelCover";
import type { Focus } from "./catalog";
import {
    consoleThumbnail,
    retryFailedThumbnail,
    retryOriginal,
} from "../coverSources";

type Props = {
    src?: string;
    fallbackSrc?: string;
    placeholder?: string;
    /** Covers one press away. They load ahead, so the screen goes straight
     * to them. */
    ahead?: string[];
    /** Show it as the pixels of a large screen. For covers that may be too
     * small for one. */
    pixelated?: boolean;
    /** The point of `src` to keep in view when only a part of it fits. */
    focus?: Focus;
};

// Wait out a few controller repeats before loading covers ahead.
const SETTLED = 300;
/** Covers to keep: a few steps back and ahead. */
const KEPT = 8;

const calm = () =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
const elsewhere = (url: string) => /^https?:/i.test(url);

/** Ask for a cover. With `read`, its pixels too, which its site has to allow. */
function request(url: string, read: boolean) {
    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    if (read) img.crossOrigin = "anonymous";
    const responsive = consoleThumbnail(url);
    if (responsive) {
        img.sizes = responsive.sizes;
        img.srcset = responsive.srcSet;
    }
    img.src = url;
    return img;
}

const Room = styled.div`
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    background: ${stage.dark};
    pointer-events: none;
    & > div,
    canvas,
    img,
    &::before,
    &::after {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
    /* The lights go down while the next cover is on its way. */
    & > div {
        transition: opacity ${stage.coverWait}ms ${base.motion.ease};
    }
    &[data-waiting] > div {
        opacity: 0.3;
    }
    /* Keep real cover art in the initial HTML, where the wall will be painted
       and about its shape, so little changes when it is. Server markup and a
       2D-only browser should still look like a stage. */
    .poster {
        --top: 10.5%;
        --tall: 52.5%;
        isolation: isolate;
        overflow: hidden;
    }
    .poster:has(~ [data-projection] canvas) {
        display: none;
    }
    .poster img {
        inset: var(--top) auto auto 50%;
        width: 100%;
        height: var(--tall);
        transform: translateX(-50%);
        object-position: calc(var(--focus-x, 0.5) * 100%)
            calc(var(--focus-y, 0.5) * 100%);
        mask: radial-gradient(
                100% 83.6% at 50% -72.4%,
                transparent 99.8%,
                ${base.color.black}
            ),
            radial-gradient(
                100% 83.6% at 50% 172.4%,
                transparent 99.8%,
                ${base.color.black}
            );
        mask-composite: intersect;
    }
    .poster img + img {
        top: calc(var(--top) + var(--tall) * 0.94);
        transform: translateX(-50%) scaleY(-1);
        opacity: 0.42;
        filter: blur(8px);
        mask: none;
    }
    .poster::after {
        content: "";
        position: absolute;
        inset: var(--top) 0 auto;
        height: var(--tall);
        background: ${stage.ends};
    }
    @media ${portraitStage} {
        .poster {
            --top: 15.6%;
            --tall: 34.2%;
        }
        /* A little left of the middle, clear of the avatar. */
        .poster img {
            object-position: calc(var(--focus-x, 0.45) * 100% + 5%)
                calc(var(--focus-y, 0.5) * 100%);
        }
    }
    &::before,
    &::after {
        content: "";
        z-index: 1;
    }
    &::before {
        background: radial-gradient(
                ellipse 29% 10% at 84% 80%,
                ${stage.pool},
                transparent
            ),
            ${stage.vignette};
        box-shadow: ${stage.shadow};
    }
    &::after {
        top: 58%;
        height: 42%;
        transform: perspective(38vh) rotateX(67deg);
        transform-origin: 50% 0;
        background: ${stage.floor};
        mask-image: linear-gradient(
            0deg,
            transparent 29%,
            ${base.color.line.hover} 67%,
            transparent
        );
    }
    @media ${portraitStage} {
        &::before {
            background: radial-gradient(
                    ellipse 29% 10% at 77% 54%,
                    ${stage.pool},
                    transparent
                ),
                ${stage.mobileVignette};
        }
        &::after {
            top: 46%;
            height: 54%;
        }
    }
`;

/** Only the two sides of a crossfade are kept. Changing selection during
 * image decode cannot repaint the current selection with a late cover. */
export default function Screen({
    src,
    fallbackSrc,
    placeholder,
    ahead = [],
    pixelated = false,
    focus,
}: Props) {
    const screen = useRef<HTMLDivElement>(null);
    const board = useRef<HTMLDivElement>(null);
    // One wall for every cover, so one can turn into the next. Null once this
    // browser turns out not to have it.
    const picture = useRef<CoverWall | null>();
    const kept = useRef(new Map<string, HTMLImageElement>());
    const poster = src || fallbackSrc || placeholder;
    /** Whether the pixels of a cover could be read, and are worth asking for. */
    const canLight = () =>
        typeof WebGL2RenderingContext !== "undefined" &&
        picture.current !== null;
    function cover(url: string) {
        const covers = kept.current;
        const img =
            covers.get(url) ?? request(url, canLight() && elsewhere(url));
        // Put the latest last, and forget the oldest.
        covers.delete(url);
        covers.set(url, img);
        if (covers.size > KEPT) covers.delete(covers.keys().next().value);
        return img;
    }
    useEffect(
        () => () => {
            picture.current?.dispose();
            picture.current = undefined;
        },
        []
    );
    useEffect(() => {
        const wall = screen.current;
        const room = wall.parentElement;
        let stopped = false,
            frame = 0,
            timer = 0;
        let observer: ResizeObserver;
        let active: HTMLCanvasElement;
        let paintedSrc: string;
        let pending: HTMLImageElement;
        const lit = canLight();
        const sources = [
            ...new Set([src, fallbackSrc, placeholder].filter(Boolean)),
        ].flatMap((url) =>
            // Its site may not share the pixels. Then paint this cover flat.
            lit && elsewhere(url)
                ? [() => cover(url), () => request(url, false)]
                : [() => cover(url)]
        );
        const waiting = window.setTimeout(() => {
            if (wall.childElementCount) room.dataset.waiting = "";
        }, stage.coverWait);
        function light(
            photo: HTMLImageElement,
            w: number,
            h: number,
            cssHeight: number,
            animate: boolean
        ) {
            if (!canLight()) return false;
            if (picture.current === undefined) {
                const canvas = document.createElement("canvas");
                picture.current = createCoverWall(canvas, stage.coverChange);
                board.current.replaceChildren(
                    ...(picture.current ? [canvas] : [])
                );
            }
            return !!picture.current?.show(
                photo,
                {
                    w,
                    h,
                    ratio: h / cssHeight,
                    pixelated,
                    geometry: wallGeometry(
                        w,
                        h,
                        photo,
                        photo.getAttribute("src") === src ? focus : undefined,
                        cssHeight
                    ),
                },
                animate
            );
        }
        function paint() {
            const photo = pending;
            const w = wall.clientWidth,
                h = wall.clientHeight;
            if (stopped || !wall.isConnected || !w || !h) return;
            const { width, height } = screenSize(w, h, window.devicePixelRatio);
            if (
                active?.width === width &&
                active.height === height &&
                paintedSrc === photo.currentSrc
            )
                return;
            clearTimeout(waiting);
            delete room.dataset.waiting;
            const canvas = active ?? document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const old = active ? undefined : wall.lastElementChild;
            // A cover painted flat stands in front of the wall.
            const covered = old && !("open" in (old as HTMLElement).dataset);
            const crop = photo.getAttribute("src") === src ? focus : undefined;
            let drawn = false;
            try {
                const lit = light(
                    photo,
                    width,
                    height,
                    h,
                    !active && !covered && !calm()
                );
                if (lit) canvas.dataset.open = "";
                else delete canvas.dataset.open;
                drawn = drawScreen(canvas, photo, crop, h, lit);
            } catch {
                // WebViews may lack Path2D or deny a drawing surface.
            }
            if (!drawn) {
                // Preserve the selected cover when canvas allocation is denied.
                active = undefined;
                if (photo.getAttribute("src") === poster)
                    wall.replaceChildren();
                else wall.replaceChildren(photo);
                return;
            }
            paintedSrc = photo.currentSrc;
            paintedCovers.set(canvas, {
                photo,
                src: paintedSrc || photo.src,
                focus: crop,
                cssHeight: h,
            });
            if (canvas === active) return;
            active = canvas;
            clearTimeout(timer);
            if (old) wall.replaceChildren(old);
            wall.appendChild(canvas);
            if (!old) return;
            if (!canvas.animate || calm()) {
                old.remove();
                return;
            }
            const fade = {
                duration: stage.screenFade,
                easing: base.motion.ease,
            };
            canvas.animate([{ opacity: 0 }, { opacity: 1 }], fade);
            if (covered && "open" in canvas.dataset)
                old.animate([{ opacity: 1 }, { opacity: 0 }], fade);
            timer = window.setTimeout(() => old.remove(), stage.screenFade);
        }
        function resize() {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(paint);
        }
        function ready() {
            if (stopped) return;
            if (typeof ResizeObserver !== "undefined" && !observer) {
                observer = new ResizeObserver(resize);
                observer.observe(wall);
            } else if (!observer) window.addEventListener("resize", resize);
            resize();
        }
        function load() {
            const ask = sources.shift();
            if (stopped) return;
            if (!ask) {
                clearTimeout(waiting);
                delete room.dataset.waiting;
                wall.replaceChildren();
                return;
            }
            pending = ask();
            pending.onload = ready;
            pending.onerror = () => {
                if (retryOriginal(pending)) return;
                kept.current.delete(pending.getAttribute("src"));
                load();
            };
            if (pending.complete && pending.naturalWidth) ready();
        }
        load();
        return () => {
            stopped = true;
            clearTimeout(waiting);
            if (pending) pending.onload = pending.onerror = null;
            observer?.disconnect();
            window.removeEventListener("resize", resize);
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            if (active?.isConnected)
                while (active.previousElementSibling)
                    active.previousElementSibling.remove();
        };
    }, [src, fallbackSrc, placeholder, poster, pixelated, focus]);
    const next = ahead.join("\n");
    useEffect(() => {
        const { connection } = navigator as Navigator & {
            connection?: { saveData?: boolean; effectiveType?: string };
        };
        if (!next || !connectionAllowsPrefetch(connection)) return;
        const timer = window.setTimeout(() => {
            // Decode it too, or its first frame on the wall comes late.
            for (const url of next.split("\n"))
                cover(url)
                    .decode?.()
                    .catch(() => kept.current.delete(url));
        }, SETTLED);
        return () => clearTimeout(timer);
    }, [next]);
    return (
        <Room data-console-wall="" aria-hidden="true">
            {poster && (
                <div
                    className="poster"
                    key={poster}
                    style={
                        focus &&
                        ({
                            "--focus-x": focus[0],
                            "--focus-y": focus[1],
                        } as CSSProperties)
                    }
                >
                    {[0, 1].map((layer) => (
                        <img
                            key={layer}
                            ref={retryFailedThumbnail}
                            {...consoleThumbnail(poster)}
                            src={poster}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={({ currentTarget: img }) => {
                                if (retryOriginal(img)) return;
                                if (
                                    placeholder &&
                                    img.getAttribute("src") !== placeholder
                                )
                                    img.src = placeholder;
                                else img.hidden = true;
                            }}
                        />
                    ))}
                </div>
            )}
            <div ref={board} data-picture="" />
            <div ref={screen} data-projection="" />
        </Room>
    );
}
