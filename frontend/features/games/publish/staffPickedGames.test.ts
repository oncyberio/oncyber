import { staffPickedGames } from "./staffPickedGames";

jest.mock("./publishedGamesServer", () => ({ loadRegisteredGame: jest.fn() }));

const entry = (id: string) => ({
    game: {
        id,
        title: id.toUpperCase(),
        tagline: "",
        description: "",
        thumbnail: "",
        players: { min: 1, max: 1 },
        tags: [],
    },
    frame: {},
});

const env = process.env;
afterEach(() => {
    process.env = env;
});

test("the published games among the picks, in pick order, while games are on", async () => {
    process.env = { ...env, GAMES_PREVIEW: "1" };
    const load = jest.fn(async (id: string) =>
        id === "gone" ? null : (entry(id) as any)
    );
    const games = await staffPickedGames(
        [
            "game:b",
            "game:party-plaza",
            "space1",
            "game:gone",
            "game:wonder-pier",
            "game:a",
        ],
        load
    );
    expect(games.map((game) => game.id)).toEqual(["b", "a"]);
    expect(load).toHaveBeenCalledTimes(3);
});

test("none while games are hidden", async () => {
    process.env = { ...env, GAMES_PREVIEW: "", NODE_ENV: "production" } as any;
    const load = jest.fn();
    expect(await staffPickedGames(["game:a"], load)).toEqual([]);
    expect(load).not.toHaveBeenCalled();
});

test("credits a house game identically on a staff feed refresh", async () => {
    process.env = { ...env, GAMES_PREVIEW: "1" };
    const load = jest.fn(
        async (id: string) =>
            ({
                ...entry(id),
                game: { ...entry(id).game, house: id === "house" },
            } as any)
    );
    const [house, guest] = await staffPickedGames(
        ["game:house", "game:guest"],
        load
    );
    expect(house.house).toBe(true);
    expect(guest.house).toBeUndefined();
});
