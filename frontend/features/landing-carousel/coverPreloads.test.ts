import { existsSync } from "fs";
import { gameScreen, HOME_GAME_IDS } from "./console/catalog";
import {
    consoleCovers,
    firstScreenCovers,
    MOBILE_GRID_QUERY,
} from "./coverPreloads";
import { fallbackCover, screenCover } from "./coverSources";

jest.mock("@utils/destinationPreviews", () => ({
    ...jest.requireActual("@utils/destinationPreviews"),
    previewForRoom: jest.fn(
        jest.requireActual("@utils/destinationPreviews").previewForRoom
    ),
}));

const card = (
    id: string,
    imageUrls: string[] = [`https://img.test/${id}`]
) => ({
    id,
    imageUrls,
});

test("names the first two covers for every screen and the next two for wide ones", () => {
    const cards = ["a", "b", "c", "d", "e", "f"].map((id) => card(id));
    expect(firstScreenCovers(cards)).toEqual([
        { href: "https://img.test/a" },
        { href: "https://img.test/b" },
        { href: "https://img.test/c", media: "(min-width: 701px)" },
        { href: "https://img.test/d", media: "(min-width: 701px)" },
    ]);
    // The wide query starts where the grid's own phone query stops.
    expect(MOBILE_GRID_QUERY).toBe("(max-width: 700px)");
});

test("uses the cover the grid will ask for first", () => {
    expect(
        firstScreenCovers([
            card("a", ["https://img.test/first", "https://img.test/second"]),
            card("no-cover", []),
        ])
    ).toEqual([
        { href: "https://img.test/first" },
        { href: fallbackCover("no-cover") },
    ]);
});

test("leaves out collages and repeated covers, and survives no feed", () => {
    expect(
        firstScreenCovers([
            {
                ...card("a"),
                collage: ["https://img.test/1", "https://img.test/2"],
            },
            card("b", ["https://img.test/same"]),
            card("c", ["https://img.test/same"]),
        ])
    ).toEqual([{ href: "https://img.test/same" }]);
    expect(firstScreenCovers(undefined)).toEqual([]);
});

test("names none when a search or filter will replace the server's cards", () => {
    const cards = ["a", "b"].map((id) => card(id));
    expect(firstScreenCovers(cards, { q: "frahm" })).toEqual([]);
    expect(firstScreenCovers(cards, { chain: "tezos" })).toEqual([]);
    expect(firstScreenCovers(cards, { owner: "0xabc" })).toEqual([]);
    expect(firstScreenCovers(cards, { collection: "punks" })).toEqual([]);
    // A category alone is the feed the server sent.
    expect(
        firstScreenCovers(cards, { q: "", category: "latest", chain: "" })
    ).toHaveLength(2);
});

test("console prioritizes the active wall on every device", () => {
    expect(consoleCovers()).toEqual([]);
    expect(consoleCovers(card("a"))).toEqual([{ href: "https://img.test/a" }]);
});

test("the wall shows, and preloads, Studio's wide shot of a space", () => {
    const space = {
        ...card("a"),
        screenImageUrl: "https://cyber.mypinata.cloud/ipfs/wide",
    };
    const [{ href }] = consoleCovers(space);
    expect(href).toBe(screenCover(space));
    expect(href).toContain("/ipfs/wide?img-width=1280");
    // A site that can't resize might send a picture of any size.
    const elsewhere = { ...space, screenImageUrl: "https://img.test/huge" };
    expect(screenCover(elsewhere)).toBeUndefined();
    expect(consoleCovers(elsewhere)).toEqual(consoleCovers(card("a")));
});

test("a game on Home shows, and preloads, the wide picture made for the screen", () => {
    const game = {
        ...card("game-hotfoot", [
            "/api/games/releases/hotfoot/1234567890abcdef/thumbnail.jpg",
        ]),
        href: "/games/hotfoot",
        room: "game",
    };
    const wide = "/console-home/screens/hotfoot.webp";
    expect(screenCover(game)).toBe(wide);
    const [cover] = consoleCovers(game);
    expect(cover.href).toBe(wide);
    expect(cover.image.srcSet).toBe(
        `/console-home/screens/hotfoot-2048.webp 2048w, ${wide} 3456w`
    );
});

test.each(
    HOME_GAME_IDS.map((id) => gameScreen("/games/" + id)?.src).filter(Boolean)
)("%s is there in both sizes", (src) => {
    for (const file of [src, src.replace(".webp", "-2048.webp")])
        expect(existsSync("public" + file)).toBe(true);
});

test("another game preloads its published thumbnail even when the release changes", () => {
    for (const release of ["1234567890abcdef", "fedcba0987654321"]) {
        const thumbnail = `/api/games/releases/lantern-tag/${release}/thumbnail.jpg`;
        const game = {
            ...card("game-lantern-tag", [thumbnail]),
            href: "/games/lantern-tag",
            room: "game",
        };
        const [cover] = consoleCovers(game);
        expect(cover.href).toBe(thumbnail);
        expect(cover.image.sizes).toContain("100vw");
        expect(cover.image.srcSet).toContain(encodeURIComponent(thumbnail));
        expect(cover.image.srcSet).toContain(`${thumbnail} 1280w`);
    }
});

test("never sends external or non-release images through the console optimizer", () => {
    for (const src of [
        "https://other.test/thumbnail.jpg",
        "/api/games/releases/one/../thumbnail.jpg",
        "/images/gallery.jpg",
    ]) {
        expect(consoleCovers(card("gallery", [src]))[0].image).toBeUndefined();
    }
});

test("a world with only its room's stock picture gets the room's shipped cover, or none", () => {
    const stock = ["https://oncyber.io/models/room/cover.jpg"];
    const previews = jest.requireMock("@utils/destinationPreviews");
    previews.previewForRoom.mockImplementation((_catalog, room) =>
        room === "shipped" ? ["/destinations/shipped.webp"] : []
    );
    expect(
        firstScreenCovers([
            { ...card("a", stock), room: "shipped" },
            // Its cover comes from a catalog the browser fetches later.
            { ...card("b", stock), room: "catalog-only" },
            // A build card keeps its own picture.
            { ...card("c", stock), room: "shipped", buildStatus: "Soon" },
            // An uploaded cover always wins.
            { ...card("d"), room: "shipped" },
        ])
    ).toEqual([
        { href: "/destinations/shipped.webp" },
        { href: stock[0], media: "(min-width: 701px)" },
        { href: "https://img.test/d", media: "(min-width: 701px)" },
    ]);
});
