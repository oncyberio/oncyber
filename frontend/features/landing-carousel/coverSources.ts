import { isUrlResizable, resize } from "@utils/urlUtils";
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
export function coverSources(card: Pick<LandingCard, "id" | "imageUrls">) {
    return [...card.imageUrls, fallbackCover(card.id)];
}

/**
 * The wide shot of a space for a big screen, when Studio saved one beside the
 * square cover on its tile. Show it from the start. A square cover first would
 * fill the screen with a crop, then change to another picture.
 */
export function screenCover({
    screenImageUrl,
}: Pick<LandingCard, "screenImageUrl">) {
    if (isUrlResizable(screenImageUrl))
        return resize(screenImageUrl, 1280, undefined, "webp");
}

/** Use one browser-selected release image for the preload, tile and curved wall.
 * Only immutable, first-party game JPEGs go through Next's image optimizer.
 * Keep full resolution for larger displays and high-density phones. */
export function consoleThumbnail(src?: string) {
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
