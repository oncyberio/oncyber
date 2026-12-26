import { gameMatches, publicGames, searchPublishedGames } from "./searchGames";

jest.mock("../gamesPreview", () => ({ gamesPreviewEnabled: () => true }));

const game = (id: string, title: string, extra = {}) =>
    ({
        id,
        title,
        tagline: "",
        description: "",
        thumbnail: "",
        players: { min: 1, max: 8 },
        tags: [],
        ...extra,
    } as any);

const LUNA = game("luna-luna-1987", "Luna Luna", { slug: "luna" });
const DRAFT = game("luna-draft", "Luna Draft");
const PICKED = game("sky-hoop", "Sky Hoop", { tags: ["moon"] });

const source = {
    linked: async () => ["luna-luna-1987"],
    picks: async () => ["space1", "game:sky-hoop"],
    load: async (id: string) =>
        ({ "luna-luna-1987": LUNA, "luna-draft": DRAFT, "sky-hoop": PICKED }[id]
            ? {
                  game: (
                      {
                          "luna-luna-1987": LUNA,
                          "luna-draft": DRAFT,
                          "sky-hoop": PICKED,
                      } as any
                  )[id],
              }
            : null),
};

describe("world search finds published games", () => {
    it("finds a game with a short address by title, address or id", async () => {
        for (const q of ["luna", "Luna Luna", "lunaluna", "luna-luna-1987"])
            expect(
                (await searchPublishedGames(q, source)).map((g) => g.id)
            ).toEqual(["luna-luna-1987"]);
    });

    it("finds staff-picked games, never other drafts", async () => {
        expect(
            (await searchPublishedGames("moon", source)).map((g) => g.id)
        ).toEqual(["sky-hoop"]);
        expect(
            (await searchPublishedGames("draft", source)).map((g) => g.id)
        ).toEqual([]);
    });

    it("waits no longer than its limit and survives a failing store", async () => {
        const slow = {
            ...source,
            linked: () => new Promise<string[]>(() => {}),
        };
        expect(
            await searchPublishedGames("luna", slow, { waitMs: 20 })
        ).toEqual([]);
        const broken = {
            ...source,
            linked: async () => {
                throw new Error("down");
            },
        };
        expect(
            (await searchPublishedGames("hoop", broken)).map((g) => g.id)
        ).toEqual(["sky-hoop"]);
    });

    it("needs two letters", async () => {
        expect(await searchPublishedGames("l", source)).toEqual([]);
        expect(gameMatches(LUNA, "")).toBe(false);
    });
});

it("lists the public search corpus for home without guessing a draft id", async () => {
    const load = jest.fn(source.load);
    const games = await publicGames({
        ...source,
        load,
        linked: async () => [LUNA.id, PICKED.id],
    });
    expect(games.map((g) => g.id)).toEqual([PICKED.id, LUNA.id]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).not.toHaveBeenCalledWith(DRAFT.id);
});

it("keeps retired titles out of discovery and search even with old links and picks", async () => {
    const load = jest.fn(async (id: string) => ({ game: game(id, id) }));
    const catalog = {
        picks: async () => ["game:party-plaza", "game:sky-hoop"],
        linked: async () => ["wonder-pier", "party-plaza"],
        load,
    };
    expect((await publicGames(catalog)).map((g) => g.id)).toEqual(["sky-hoop"]);
    expect(await searchPublishedGames("wonder", catalog)).toEqual([]);
    expect(load.mock.calls.flat()).toEqual(["sky-hoop", "sky-hoop"]);
});
