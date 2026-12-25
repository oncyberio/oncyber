import { useEffect, useRef } from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import { isUrlResizable, resize as resizeCover } from "@utils/urlUtils";
import { CYBER_WAREHOUSE_COVER } from "@utils/destinationCover";
import { drawScreen, portraitStage, screenSize, wallGeometry } from "./display";
import { createLedWall, type LedWall } from "./ledWall";
import {
    consoleThumbnail,
    retryFailedThumbnail,
    retryOriginal,
} from "../coverSources";

type Props = {
    src?: string;
    screenImageUrl?: string;
    fallbackSrc?: string;
    placeholder?: string;
    luna?: boolean;
};

// Wait out a few controller repeats before spending bandwidth on the wall.
const DETAIL_DELAY = 300;

// Shipped room previews have matching full-size files beside their 1280px tiles.
function localMaster(src?: string) {
    if (src === CYBER_WAREHOUSE_COVER)
        return "/landing-build/cyber-warehouse.jpg";
    if (
        /^\/landing-build\/gallery-previews\/[a-z0-9-]+-gpt-1280\.webp$/.test(
            src
        )
    )
        return src.replace("-1280.webp", ".webp");
}

// The lamps read a cover's pixels, which another site has to allow.
function readable(img: HTMLImageElement, url: string) {
    if (/^https?:/i.test(url)) img.crossOrigin = "anonymous";
}
const picture = (url: string) => url.split("?")[0];
const calm = () =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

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
    /* Keep real cover art in the initial HTML and below the projected wall.
       Server markup and a 2D-only browser should still look like a stage. */
    .poster {
        position: absolute;
        inset: 0;
        isolation: isolate;
        overflow: hidden;
    }
    .poster img {
        height: 60%;
        object-position: 50% 35%;
        mask-image: linear-gradient(black 92%, transparent);
    }
    .poster img + img {
        top: 58%;
        transform: scaleY(-1);
        opacity: 0.42;
        filter: blur(8px);
    }
    @media ${portraitStage} {
        .poster img {
            height: 50%;
        }
        .poster img + img {
            top: 48%;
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
    screenImageUrl,
    fallbackSrc,
    placeholder,
    luna = false,
}: Props) {
    const screen = useRef<HTMLDivElement>(null);
    const board = useRef<HTMLDivElement>(null);
    // One set of lamps for every cover, so one can turn into the next.
    // Null once this browser turns out not to have them.
    const lamps = useRef<LedWall | null>();
    const poster = src || fallbackSrc || placeholder;
    useEffect(
        () => () => {
            lamps.current?.dispose();
            lamps.current = undefined;
        },
        []
    );
    useEffect(() => {
        const wall = screen.current;
        let stopped = false,
            frame = 0,
            timer = 0,
            detailTimer = 0;
        let observer: ResizeObserver;
        let active: HTMLCanvasElement;
        let paintedSrc: string;
        let pending: HTMLImageElement;
        let detail: HTMLImageElement;
        const original = screenImageUrl || src;
        const local = localMaster(src);
        const canLight =
            typeof WebGL2RenderingContext !== "undefined" &&
            lamps.current !== null;
        // Ask for a cover the lamps can read, then for one to paint flat.
        const sources = [
            ...new Set([src, fallbackSrc, placeholder].filter(Boolean)),
        ].flatMap((url) =>
            canLight && /^https?:/i.test(url)
                ? [
                      { url, read: true },
                      { url, read: false },
                  ]
                : [{ url, read: false }]
        );
        let lit = false;
        function light(
            photo: HTMLImageElement,
            w: number,
            h: number,
            cssHeight: number,
            animate: boolean
        ) {
            if (!canLight) return false;
            if (lamps.current === undefined) {
                const canvas = document.createElement("canvas");
                lamps.current = createLedWall(canvas, stage.lampChange);
                board.current.replaceChildren(
                    ...(lamps.current ? [canvas] : [])
                );
            }
            return !!lamps.current?.show(
                photo,
                {
                    w,
                    h,
                    ratio: h / cssHeight,
                    geometry: wallGeometry(
                        w,
                        h,
                        photo,
                        luna && photo.getAttribute("src") === src,
                        cssHeight
                    ),
                },
                animate
            );
        }
        function loadDetail() {
            const { connection } = navigator as Navigator & {
                connection?: { saveData?: boolean; effectiveType?: string };
            };
            if (stopped || !active || !connectionAllowsPrefetch(connection))
                return;
            // Studio's wide shot can be a different crop from the tile.
            // Request a cacheable size only for the settled selection. A lamp
            // averages several pixels, so the smallest size is plenty there.
            const size =
                [1280, 1600, 2048, 2560].find(
                    (n) => lit || n >= active.width
                ) || 3120;
            const url = local || resizeCover(original, size, undefined, "webp");
            if (
                url === pending.getAttribute("src") ||
                pending.naturalWidth >= size
            )
                return;
            detail = new Image();
            detail.alt = "";
            detail.decoding = "async";
            detail.referrerPolicy = "no-referrer";
            if (lit) readable(detail, url);
            detail.onload = () => {
                if (stopped || detail.naturalWidth <= pending.naturalWidth)
                    return;
                paint(detail);
            };
            detail.src = url;
        }
        function paint(photo = pending) {
            const w = wall.clientWidth,
                h = wall.clientHeight;
            if (stopped || !wall.isConnected || !w || !h) return;
            const { width, height } = screenSize(w, h, window.devicePixelRatio);
            const upgrade = photo !== pending;
            if (
                !upgrade &&
                active?.width === width &&
                active.height === height &&
                paintedSrc === photo.currentSrc
            )
                return;
            const canvas =
                !upgrade && active ? active : document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            let drawn = false;
            try {
                lit = light(
                    photo,
                    width,
                    height,
                    h,
                    canvas !== active && !calm()
                );
                drawn = drawScreen(
                    canvas,
                    photo,
                    luna && photo.getAttribute("src") === src,
                    h,
                    lit
                );
            } catch {
                // WebViews may lack Path2D or deny a drawing surface.
            }
            if (!drawn) {
                if (upgrade) return;
                // Preserve the selected cover when canvas allocation is denied.
                active = undefined;
                if (pending.getAttribute("src") === poster)
                    wall.replaceChildren();
                else wall.replaceChildren(pending);
                return;
            }
            paintedSrc = photo.currentSrc;
            if (canvas === active) return;
            pending = photo;
            active = canvas;
            // The lamps already average this file. Only another shot helps them.
            const same = local || picture(original) === picture(photo.src);
            if (
                !luna &&
                !detail &&
                !(lit && same) &&
                (local || isUrlResizable(original))
            )
                detailTimer = window.setTimeout(loadDetail, DETAIL_DELAY);
            const old = wall.lastElementChild;
            clearTimeout(timer);
            if (old) wall.replaceChildren(old);
            wall.appendChild(canvas);
            if (!old) return;
            if (!canvas.animate || calm()) {
                old.remove();
                return;
            }
            canvas.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: stage.screenFade,
                easing: base.motion.ease,
            });
            timer = window.setTimeout(() => old.remove(), stage.screenFade);
        }
        function resize() {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => paint());
        }
        function load() {
            const next = sources.shift();
            if (stopped) return;
            if (!next) {
                wall.replaceChildren();
                return;
            }
            const { url, read } = next;
            pending = new Image();
            pending.alt = "";
            pending.decoding = "async";
            pending.referrerPolicy = "no-referrer";
            if (read) readable(pending, url);
            pending.onload = () => {
                if (stopped) return;
                if (typeof ResizeObserver !== "undefined" && !observer) {
                    observer = new ResizeObserver(resize);
                    observer.observe(wall);
                } else if (!observer) window.addEventListener("resize", resize);
                resize();
            };
            pending.onerror = () => {
                if (!retryOriginal(pending)) load();
            };
            const responsive = consoleThumbnail(url);
            if (responsive) {
                pending.sizes = responsive.sizes;
                pending.srcset = responsive.srcSet;
            }
            pending.src = url;
        }
        load();
        return () => {
            stopped = true;
            clearTimeout(detailTimer);
            if (detail) detail.onload = null;
            if (pending) pending.onload = pending.onerror = null;
            observer?.disconnect();
            window.removeEventListener("resize", resize);
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            if (active?.isConnected)
                while (active.previousElementSibling)
                    active.previousElementSibling.remove();
        };
    }, [src, screenImageUrl, fallbackSrc, placeholder, poster, luna]);
    return (
        <Room data-console-wall="" aria-hidden="true">
            {poster && (
                <div className="poster" key={poster}>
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
            <div ref={board} data-lamps="" />
            <div ref={screen} data-projection="" />
        </Room>
    );
}
