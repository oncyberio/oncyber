import type { LandingCard } from "../types";

export const LUNA = "/games/luna-luna-1987";
export const LUNA_SCREEN = "/console-home/luna.webp";
export const LUNA_PHONE = "/console-home/luna-mobile.webp";
export const PHONE_COVER = "(max-width: 790px)";

export function homeQuery(query: Record<string, unknown>) {
    return ![
        "profile",
        "profileLink",
        "lobby",
        "create",
        "q",
        "category",
        "chain",
        "owner",
        "collection",
        "templateSearch",
        "templateCategory",
        "spaces",
        "spacesFilter",
    ].some((key) => query[key] !== undefined);
}

export function isGame(card: LandingCard) {
    return card.room === "game" && card.href.startsWith("/games/");
}

/** Staff order comes first, followed by other linked releases. Luna leads when public. */
export function gameShelf(feed: LandingCard[], listed: LandingCard[]) {
    const games = new Map<string, LandingCard>();
    for (const card of [...feed.filter(isGame), ...listed]) {
        const existing = games.get(card.href);
        if (!existing || card.house || !existing.imageUrls.length)
            games.set(card.href, card);
    }
    return Array.from(games.values()).sort(
        (a, b) => Number(b.href === LUNA) - Number(a.href === LUNA)
    );
}
