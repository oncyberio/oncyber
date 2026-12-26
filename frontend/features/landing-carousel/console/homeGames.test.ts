import { getServerSideProps } from "../../../pages";
import type { LandingPageProps } from "../types";

const mockLoad = jest.fn();
const mockCards = [
    { id: "game-other", href: "/games/other", room: "game", imageUrls: [] },
];
jest.mock("../../../pages/landing-carousel", () => () => null);
jest.mock("@features/games/gamesPreview", () => ({
    gamesPreviewEnabled: () => true,
}));
jest.mock("@features/games/publish/publishedGamesServer", () => ({
    loadRegisteredGame: (id: string) => mockLoad(id),
}));
jest.mock("@utils/serverside/landingServerSideProps", () => ({
    landingServerSideProps: async () => ({
        props: { initialFeed: { cards: mockCards } },
    }),
}));

async function home(query = {}) {
    const result = await getServerSideProps({ query } as Parameters<
        typeof getServerSideProps
    >[0]);
    if (!("props" in result)) throw Error("Expected the console");
    const props: LandingPageProps = await result.props;
    return props.consoleGames;
}

beforeEach(() => mockLoad.mockReset());

test("Home and lobby invites read only the three featured game releases", async () => {
    const ids = ["luna-luna-1987", "hotfoot", "chain-net"];
    mockLoad.mockImplementation(async (id) => ({
        game: { id, title: id, house: true, thumbnail: "/" + id + ".jpg" },
    }));
    for (const query of [{}, { lobby: "1" }]) {
        mockLoad.mockClear();
        const games = await home(query);
        expect(mockLoad.mock.calls.flat()).toEqual(ids);
        expect(games.map((card) => card.href)).toEqual(
            ids.map((id) => "/games/" + id)
        );
        expect(games[2].imageUrls).toEqual(["/chain-net.jpg"]);
    }
});

test("unavailable and unlisted games stay out without hiding public releases", async () => {
    mockLoad
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockResolvedValueOnce({ game: { id: "hotfoot", title: "Unlisted" } })
        .mockResolvedValueOnce({
            game: { id: "chain-net", title: "Chain Net", slug: "chain-net" },
        });
    expect((await home()).map((card) => card.title)).toEqual(["Chain Net"]);
});

test("search and other discovery pages keep their own results", async () => {
    expect(await home({ q: "other" })).toBeUndefined();
    expect(mockLoad).not.toHaveBeenCalled();
});
