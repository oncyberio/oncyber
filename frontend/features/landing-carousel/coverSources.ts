import { isUrlResizable, resize } from "@utils/urlUtils";
import { gameScreen } from "./console/catalog";
import type { LandingCard } from "./types";

/** Stable reference-mark variants: a world keeps its cover across pages/filters. */
export function fallbackCover(id: string): string {
    let hash = 2166136261;
    for (let index = 0; index < id.length; index++) {
        hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
    }
    return `/brand/world-placeholders/mark-${
        ((hash >>> 0) % 6) + 1
    }-gpt-1280.webp`;
}

/** Real covers always win; the same local fallback serves DOM and WebGL cards. */
export function coverSources(
    card: Pick<LandingCard, "id" | "imageUrls"> &
        Partial<Pick<LandingCard, "href">>
) {
    const sources = [...card.imageUrls];
    // If a featured release is missing its small cover or it fails to load,
    // use the same artwork as the TV before trying a generic placeholder.
    const screen = gameScreen(card.href)?.src;
    if (screen && !sources.includes(screen)) sources.push(screen);
    return [...sources, fallbackCover(card.id)];
}

/**
 * The wide picture of a card for a big screen: the one made for a game on
 * Home, or the one Studio saved beside the square cover on a space's tile.
 * Show it from the start. A square cover first would fill the screen with a
 * crop, then change to another picture.
 */
export function screenCover({
    href,
    screenImageUrl,
}: Partial<Pick<LandingCard, "href" | "screenImageUrl">>) {
    const game = gameScreen(href);
    if (game) return game.src;
    if (isUrlResizable(screenImageUrl))
        return resize(screenImageUrl, 1280, undefined, "webp");
}

/** Use one browser-selected release image for the preload, tile and curved wall.
 * Only immutable, first-party game JPEGs go through Next's image optimizer.
 * Keep full resolution for larger displays and high-density phones. */
export function consoleThumbnail(src?: string) {
    if (/^\/console-home\/screens\/[a-z0-9-]+\.webp$/.test(src))
        return {
            // A phone held upright shows less than half of its width.
            sizes: "(max-aspect-ratio: 9/10) 160vw, (max-height: 510px) 80vw, 100vw",
            srcSet: `${src.replace(".webp", "-2048.webp")} 2048w, ${src} 3456w`,
        };
    if (
        !src ||
        !/^\/api\/games\/releases\/[a-z0-9_-]+\/[a-f0-9]{16}\/thumbnail\.jpg$/.test(
            src
        )
    )
        return;
    const url = encodeURIComponent(src);
    return {
        sizes: "(max-width: 620px) 100vw, 1280px",
        srcSet: `/_next/image?url=${url}&w=828&q=75 828w, /_next/image?url=${url}&w=1080&q=75 1080w, ${src} 1280w`,
    };
}

/** An optimizer miss should retry the published original before a placeholder. */
export function retryOriginal(img: HTMLImageElement) {
    if (!img.srcset || img.currentSrc === img.src) return false;
    img.removeAttribute("srcset");
    return true;
}

/** An SSR image can fail before React attaches its error handler. */
export function retryFailedThumbnail(img: HTMLImageElement | null) {
    if (img?.complete && !img.naturalWidth) retryOriginal(img);
}
