import type { LandingCard } from "../types";

export const LUNA = "/games/luna-luna-1987";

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

// Studio's existing destination slugs. Keep the original cards so ownership,
// opening state and the Studio action are shared across both shelves.
const socialRooms = new Set([
    "loft",
    "cyberwarehouse",
    "oncyberspace_01",
    "icebreakerlounge",
    "livenest",
    "theloftbywondervault",
    "thepenthouse",
    "atarixeveryrealmretrogamedenpod",
    "atarixeveryrealmbarloungepod",
    "theflathouse",
    "rockhouse",
    "ride_airyhouse",
]);

export function templateShelves(cards: LandingCard[]) {
    const hangouts = cards.filter(
        (card) =>
            socialRooms.has(card.room) ||
            card.tags.includes("hangout") ||
            card.id === "template-blank"
    );
    // Feature a free, ready-to-use space first. Otherwise keep Studio's order
    // (owned and free before collectibles), including any uploaded templates.
    function feature(list: LandingCard[], room: string) {
        const first = list.find(
            (card) => card.room === room && card.templateStatus === "free"
        );
        if (!first || first === list[0]) return list;
        return [first, ...list.filter((card) => card !== first)];
    }
    return {
        Templates: feature(cards, "white-cube"),
        Hangouts: feature(hangouts, "loft"),
    };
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
