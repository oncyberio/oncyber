import {
    MY_GAMES_HREF,
    filterMyGames,
    gameStatusLabel,
    myGameCard,
    publishedLabel,
    sortMyGames,
    type MyGame,
} from "./model";

const game = (more: Partial<MyGame> = {}): MyGame => ({
    id: "tile-rush",
    title: "Tile Rush",
    tagline: "be the first on the lit tile",
    thumbnail: "/api/games/releases/tile-rush/1111111111111111/thumbnail.jpg",
    status: "unlisted",
    release: "1".repeat(16),
    publishedAt: "2026-12-08T17:00:00.000Z",
    url: "/games/tile-rush",
    slug: null,
    ...more,
});

describe("my games", () => {
    test("an unlisted game is a draft", () => {
        expect(gameStatusLabel("unlisted")).toBe("Draft");
        expect(gameStatusLabel("listed")).toBe("Listed");
        expect(gameStatusLabel("unpublished")).toBe("Taken down");
    });

    test("a card opens the game at its address and says it is a draft", () => {
        expect(myGameCard(game())).toMatchObject({
            id: "tile-rush",
            title: "Tile Rush",
            href: "/games/tile-rush",
            actionLabel: "Play Tile Rush",
            description: "be the first on the lit tile",
            imageUrls: [
                "/api/games/releases/tile-rush/1111111111111111/thumbnail.jpg",
            ],
            destinationStatus: "Draft",
            buildStatus: "Published Dec 8, 2026",
        });
        // Its short address, when it holds one.
        expect(
            myGameCard(game({ url: "/tile-rush", slug: "tile-rush" })).href
        ).toBe("/tile-rush");
        // No picture and no tagline is still a card.
        expect(
            myGameCard(game({ thumbnail: "", tagline: undefined }))
        ).toMatchObject({ imageUrls: [], description: "" });
    });

    test("a game taken down has no page to open", () => {
        expect(myGameCard(game({ status: "unpublished" }))).toMatchObject({
            href: MY_GAMES_HREF,
            destinationStatus: "Taken down",
            buildStatus: "Publish it again to bring it back",
        });
    });

    test("a date that is not one says nothing", () => {
        expect(publishedLabel("soon")).toBe("");
        expect(myGameCard(game({ publishedAt: "" })).buildStatus).toBe(
            "Published"
        );
    });

    test("newest first, taken down ones last", () => {
        const sorted = sortMyGames([
            game({ id: "old", publishedAt: "2026-12-01T00:00:00.000Z" }),
            game({
                id: "down",
                status: "unpublished",
                publishedAt: "2026-12-09T00:00:00.000Z",
            }),
            game({ id: "new", publishedAt: "2026-12-08T00:00:00.000Z" }),
        ]);
        expect(sorted.map((one) => one.id)).toEqual(["new", "old", "down"]);
    });

    test("search reads the title, the id, the link and the state", () => {
        const games = [
            game(),
            game({ id: "ace", title: "ACE! Tennis", tagline: "arcade tennis" }),
            game({ id: "padel", title: "Padel", status: "unpublished" }),
        ];
        const ids = (query: string) =>
            filterMyGames(games, query).map((one) => one.id);
        expect(ids("")).toEqual(["tile-rush", "ace", "padel"]);
        expect(ids("tennis")).toEqual(["ace"]);
        expect(ids("TILE rush")).toEqual(["tile-rush"]);
        expect(ids("taken down")).toEqual(["padel"]);
        expect(ids("draft")).toEqual(["tile-rush", "ace"]);
        expect(ids("nothing")).toEqual([]);
    });
});
