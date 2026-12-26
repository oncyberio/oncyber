import { gamePickId, pickedGameId, staffPickGameCards } from "./staffPickCards";

test("a game's staff pick id sits beside the spaces' own", () => {
    expect(gamePickId("sky-run")).toBe("game:sky-run");
    expect(pickedGameId("game:sky-run")).toBe("sky-run");
    expect(pickedGameId("abc123")).toBeNull();
    expect(pickedGameId("game:")).toBeNull();
    expect(pickedGameId(7)).toBeNull();
});

test("picked games become landing cards; anything malformed is left out", () => {
    const cards = staffPickGameCards([
        {
            id: "sky-run",
            title: "Sky Run",
            tagline: "Hoops in the clouds",
            description: "Fly",
            thumbnail: "/api/games/releases/sky-run/r1/thumbnail.jpg",
            players: { min: 1, max: 8 },
            tags: ["flying"],
        },
        { id: 3 },
        null,
    ]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
        id: "game-sky-run",
        href: "/games/sky-run",
        room: "game",
        tags: ["game", "flying"],
        imageUrls: ["/api/games/releases/sky-run/r1/thumbnail.jpg"],
        buildStatus: "Hoops in the clouds · 1 to 8 players",
    });
    expect(staffPickGameCards(undefined)).toEqual([]);
});

test("a cached feed cannot reintroduce retired game cards", () => {
    const cards = staffPickGameCards([
        { id: "party-plaza", title: "Party Plaza" },
        { id: "wonder-pier", title: "Wonder Pier" },
        { id: "wonder-pier-race", title: "Another game" },
    ]);
    expect(cards.map((card) => card.id)).toEqual(["game-wonder-pier-race"]);
});

test("incomplete game metadata cannot break the rest of a feed", () => {
    const [first, second] = staffPickGameCards([
        {
            id: "sky",
            title: "Sky",
            players: null,
            tags: {},
            description: {},
            thumbnail: {},
        },
        { id: "pond", title: "Pond", tags: ["fishing"] },
    ]);
    expect(first).toMatchObject({
        title: "Sky",
        description: "",
        imageUrls: [],
        tags: ["game"],
    });
    expect(first.players).toBeUndefined();
    expect(second.tags).toEqual(["game", "fishing"]);
});
