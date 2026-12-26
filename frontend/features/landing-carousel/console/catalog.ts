import type { LandingCard } from "../types";

/** Home's games by the name in their address. Joga3000 keeps its first one. */
export const HOME_GAME_IDS = ["luna-luna-1987", "hotfoot", "hoop3000"] as const;

/**
 * A point of a picture, as shares of its width and height, and how much
 * closer to it a window may come that would show the whole picture.
 */
export type Focus = readonly [x: number, y: number, closer?: number];

/**
 * The games with a picture as wide as Home's screen (3456 x 960) in
 * `public/console-home/screens`, named after them, and a copy 2048 pixels
 * wide. It shows the game alone, without words or controls laid over it. A
 * window of another shape shows a part of it, around this point. Any other
 * game shows the picture it was published with.
 */
const focus: Partial<Record<(typeof HOME_GAME_IDS)[number], Focus>> = {
    // The gate, and the sign above it.
    "luna-luna-1987": [0.5, 0.34],
    // The striker on the ball, and the board with the name behind.
    hotfoot: [0.46, 0.475],
    // The name on the mural, and the dunk beside it.
    hoop3000: [0.485, 0.47, 1.3],
};

/** The wide picture of one of Home's games, by the address it is played at. */
export function gameScreen(href?: string) {
    const id = HOME_GAME_IDS.find((id) => href === "/games/" + id);
    return id && focus[id]
        ? { src: `/console-home/screens/${id}.webp`, focus: focus[id] }
        : undefined;
}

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

/** Keep Home curated even when more staff picks or search results arrive. */
export function gameShelf(feed: LandingCard[], listed: LandingCard[]) {
    const games = new Map<string, LandingCard>();
    for (const card of [...feed.filter(isGame), ...listed]) {
        const existing = games.get(card.href);
        if (!existing || card.house || !existing.imageUrls.length)
            games.set(card.href, card);
    }
    return HOME_GAME_IDS.flatMap((id) => {
        const card = games.get("/games/" + id);
        return card ? [card] : [];
    });
}
