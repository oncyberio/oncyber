/** @jest-environment node */
jest.mock("@features/games/gamesPreview", () => ({
    gamesPreviewEnabled: () => true,
}));
const mockLoad = jest.fn();
jest.mock("@features/games/publish/publishedGamesServer", () => ({
    loadRegisteredGame: (id: string) => mockLoad(id),
    recordsResults: async () => false,
}));
jest.mock("@features/games/gameSlugServer", () => ({
    linkedGameIds: async () => ["hoops", "hotfoot"],
}));
jest.mock("@utils/staffPicks", () => ({
    readStaffPickIds: async () => ["game:sky"],
}));
jest.mock("@utils/firebaseAdmin", () => ({ db: {} }));

import Api from "./index";

// Called as the server calls it; the service's own types bind `this`.
const GamesService = Api as any;

const game = (id: string) => ({
    game: {
        id,
        title: id,
        tagline: "",
        description: "",
        thumbnail: "",
        players: { min: 1, max: 4 },
        partySizes: [2],
        matchmaking: true,
        tags: [],
    },
});

it("lists the public games with who they are for, and keeps the list", async () => {
    // The registry is down: nothing is listed, and nothing is remembered.
    mockLoad.mockRejectedValue(new Error("down"));
    expect(await GamesService.discover({})).toEqual({ games: [] });
    mockLoad.mockClear();
    mockLoad.mockImplementation(async (id: string) => ({
        game: {
            ...game(id).game,
            // An eligible Home release without a short address or staff
            // pick. The unlisted Luna release must stay out of discovery.
            house: id === "hoop3000",
            slug: id === "hotfoot" ? "joga" : undefined,
        },
    }));
    const { games } = await GamesService.discover({});
    expect(games.map((g: any) => g.id)).toEqual([
        "sky",
        "hoops",
        "hotfoot",
        "hoop3000",
    ]);
    expect(
        mockLoad.mock.calls.flat().filter((id) => id === "hotfoot")
    ).toHaveLength(1);
    expect(games[0].play).toMatchObject({ matchmaking: true, formats: [2] });
    const asked = mockLoad.mock.calls.length;
    await GamesService.discover({});
    expect(mockLoad.mock.calls.length).toBe(asked);
});
