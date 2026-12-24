import { useEffect, useRef } from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import { isUrlResizable, resize as resizeCover } from "@utils/urlUtils";
import { CYBER_WAREHOUSE_COVER } from "@utils/destinationCover";
import { drawScreen, portraitStage, screenSize } from "./display";
import { LUNA_PHONE, PHONE_COVER } from "./catalog";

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
    .poster picture + picture img {
        top: 58%;
        transform: scaleY(-1);
        opacity: 0.42;
        filter: blur(8px);
    }
    @media ${portraitStage} {
        .poster img {
            height: 50%;
        }
        .poster picture + picture img {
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
    const poster = src || fallbackSrc || placeholder;
    useEffect(() => {
        const wall = screen.current;
        let stopped = false,
            frame = 0,
            timer = 0,
            detailTimer = 0;
        let observer: ResizeObserver;
        let active: HTMLCanvasElement;
        let pending: HTMLImageElement;
        let detail: HTMLImageElement;
        const phone = luna && window.matchMedia?.(PHONE_COVER);
        const original = screenImageUrl || src;
        const local = localMaster(src);
        let primary: string;
        let sources: string[];
        function loadDetail() {
            const { connection } = navigator as Navigator & {
                connection?: { saveData?: boolean; effectiveType?: string };
            };
            if (stopped || !active || !connectionAllowsPrefetch(connection))
                return;
            // Studio's wide shot can be a different crop from the tile.
            // Request a cacheable size only for the settled selection.
            const size =
                [1280, 1600, 2048, 2560].find((n) => n >= active.width) || 3120;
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
            if (!upgrade && active?.width === width && active.height === height)
                return;
            const canvas =
                !upgrade && active ? active : document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            let drawn = false;
            try {
                drawn = drawScreen(
                    canvas,
                    photo,
                    luna && photo.getAttribute("src") === primary,
                    h
                );
            } catch {
                // WebViews may lack Path2D or deny a drawing surface.
            }
            if (!drawn) {
                if (upgrade) return;
                // Preserve the selected cover when canvas allocation is denied.
                active = undefined;
                if (pending.getAttribute("src") === primary)
                    wall.replaceChildren();
                else wall.replaceChildren(pending);
                return;
            }
            if (canvas === active) return;
            pending = photo;
            active = canvas;
            if (!luna && !detail && (local || isUrlResizable(original)))
                detailTimer = window.setTimeout(loadDetail, DETAIL_DELAY);
            const old = wall.lastElementChild;
            clearTimeout(timer);
            if (old) wall.replaceChildren(old);
            wall.appendChild(canvas);
            if (!old) return;
            if (
                !canvas.animate ||
                window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
            ) {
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
            const url = sources.shift();
            if (stopped) return;
            if (!url) {
                wall.replaceChildren();
                return;
            }
            pending = new Image();
            pending.alt = "";
            pending.decoding = "async";
            pending.referrerPolicy = "no-referrer";
            pending.onload = () => {
                if (stopped) return;
                if (typeof ResizeObserver !== "undefined" && !observer) {
                    observer = new ResizeObserver(resize);
                    observer.observe(wall);
                } else if (!observer) window.addEventListener("resize", resize);
                resize();
            };
            pending.onerror = load;
            pending.src = url;
        }
        function loadWall() {
            if (pending) pending.onload = pending.onerror = null;
            cancelAnimationFrame(frame);
            observer?.disconnect();
            observer = undefined;
            window.removeEventListener("resize", resize);
            active = undefined;
            primary = phone && phone.matches ? LUNA_PHONE : src;
            sources = [
                ...new Set(
                    [primary, src, fallbackSrc, placeholder].filter(Boolean)
                ),
            ];
            load();
        }
        if (phone) phone.addEventListener?.("change", loadWall);
        loadWall();
        return () => {
            stopped = true;
            clearTimeout(detailTimer);
            if (detail) detail.onload = null;
            if (phone) phone.removeEventListener?.("change", loadWall);
            if (pending) pending.onload = pending.onerror = null;
            observer?.disconnect();
            window.removeEventListener("resize", resize);
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            if (active?.isConnected)
                while (active.previousElementSibling)
                    active.previousElementSibling.remove();
        };
    }, [src, screenImageUrl, fallbackSrc, placeholder, luna]);
    return (
        <Room data-console-wall="" aria-hidden="true">
            {poster && (
                <div className="poster" key={poster}>
                    {[0, 1].map((layer) => (
                        <picture key={layer}>
                            {luna && (
                                <source
                                    media={PHONE_COVER}
                                    srcSet={LUNA_PHONE}
                                />
                            )}
                            <img
                                src={poster}
                                alt=""
                                referrerPolicy="no-referrer"
                                onError={({ currentTarget: img }) => {
                                    const source = img.previousElementSibling;
                                    if (
                                        source &&
                                        img.currentSrc.endsWith(LUNA_PHONE)
                                    ) {
                                        source.removeAttribute("srcset");
                                        return;
                                    }
                                    if (
                                        placeholder &&
                                        img.getAttribute("src") !== placeholder
                                    )
                                        img.src = placeholder;
                                    else img.hidden = true;
                                }}
                            />
                        </picture>
                    ))}
                </div>
            )}
            <div ref={screen} data-projection="" />
        </Room>
    );
}
