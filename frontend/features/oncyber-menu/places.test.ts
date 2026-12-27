import type { LandingCard } from "@features/landing-carousel/types";
import { forgetPlaces, loadPlaces, pickPlaces } from "./places";

const mockFeed = jest.fn();
jest.mock("@features/landing-carousel/data", () => ({
    fetchLandingFeed: (category: string) => mockFeed(category),
}));

const card = (href: string, more: Partial<LandingCard> = {}) =>
    ({
        id: href,
        href,
        title: href,
        room: href.startsWith("/games/") ? "game" : "white-cube",
        imageUrls: ["cover"],
        tags: [],
        ...more,
    } as LandingCard);
const cards = [
    card("/games/luna-luna-1987"),
    card("/games/hotfoot"),
    card("/games/hoop3000"),
    card("/games/ace"),
    card("/a/gallery"),
    card("/b/gallery"),
    card("/c/loft", { room: "loft" }),
];
const pick = (more: Partial<Parameters<typeof pickPlaces>[1]> = {}) =>
    pickPlaces(cards, { path: "/", partySize: 1, ...more }).map(
        ({ href }) => href
    );

it("offers three games, somewhere to meet and a gallery", () => {
    expect(pick()).toEqual([
        "/games/luna-luna-1987",
        "/games/hotfoot",
        "/games/hoop3000",
        "/c/loft",
        "/a/gallery",
    ]);
});

it("never offers the place the visitor is in", () => {
    expect(pick({ path: "/games/hotfoot" })).not.toContain("/games/hotfoot");
    expect(pick({ path: "/x", id: "/c/loft" })).toEqual([
        "/games/luna-luna-1987",
        "/games/hotfoot",
        "/games/hoop3000",
        "/a/gallery",
        "/b/gallery",
    ]);
});

it("puts the party's game first", () => {
    expect(pick({ partyGame: "ace", partySize: 2 })[0]).toBe("/games/ace");
});

it("asks once for a while, and again after it failed", async () => {
    forgetPlaces();
    mockFeed.mockRejectedValueOnce(new Error("offline"));
    await expect(loadPlaces(0)).rejects.toThrow("offline");
    mockFeed.mockImplementation(async (category) => ({
        cards:
            category === "staff" ? [card("/games/ace")] : [card("/a/gallery")],
    }));
    const found = await loadPlaces(1);
    // Few spaces among the picks: the popular ones fill up.
    expect(found.map(({ href }) => href)).toEqual(["/games/ace", "/a/gallery"]);
    mockFeed.mockClear();
    await loadPlaces(2);
    expect(mockFeed).not.toHaveBeenCalled();
    await loadPlaces(10 * 60_000);
    expect(mockFeed).toHaveBeenCalled();
});

it("finds matches beyond the default picks without changing the shelf", () => {
    const usual = pick();
    expect(pick({ query: "ace" })).toEqual(["/games/ace"]);
    expect(pick({ query: "gallery" })).toEqual(["/a/gallery", "/b/gallery"]);
    expect(pick({ query: "gallery", path: "/a/gallery" })).toEqual([
        "/b/gallery",
    ]);
    expect(pick({ query: "gallery", id: "/b/gallery" })).toEqual([
        "/a/gallery",
    ]);
    expect(pick({ query: "games", partyGame: "ace" })[0]).toBe("/games/ace");
    expect(pick({ query: "   " })).toEqual(usual);
    expect(pick({ query: "missing" })).toEqual([]);
});

it("searches names, titles and tags locally, with accents and separated numbers", () => {
    mockFeed.mockClear();
    const one = card("/games/hotfoot", {
        title: "Joga3000",
        creator: "Ráyan",
        artistNames: ["Élodie"],
        tags: ["Futsal"],
    });
    for (const query of ["joga 3000", "JOGA3000", "elodie futsal", "rayan"]) {
        expect(pickPlaces([one], { path: "/", partySize: 1, query })).toEqual([
            one,
        ]);
    }
    expect(mockFeed).not.toHaveBeenCalled();
});
