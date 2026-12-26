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
    const ids = ["luna-luna-1987", "hotfoot", "hoop3000"];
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
        expect(games[2].imageUrls).toEqual(["/hoop3000.jpg"]);
    }
});

test("unavailable and unlisted games stay out without hiding public releases", async () => {
    mockLoad
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockResolvedValueOnce({ game: { id: "hotfoot", title: "Unlisted" } })
        .mockResolvedValueOnce({
            game: { id: "hoop3000", title: "Hoop3000", slug: "hoop3000" },
        });
    expect((await home()).map((card) => card.title)).toEqual(["Hoop3000"]);
});

test("search and other discovery pages keep their own results", async () => {
    expect(await home({ q: "other" })).toBeUndefined();
    expect(mockLoad).not.toHaveBeenCalled();
});

test("the sports tiles follow the active release's card when the publisher has no automatic capture", async () => {
    const release = "abcdef1234567890";
    mockLoad.mockImplementation(async (id) => ({
        game: { id, title: id, house: true, thumbnail: "" },
        frame: { release },
    }));
    const cards = await home();
    expect(cards[0].imageUrls).toEqual([]);
    for (const [index, id] of ["hotfoot", "hoop3000"].entries()) {
        expect(cards[index + 1].imageUrls).toEqual([
            `/api/games/releases/${id}/${release}/card.jpg`,
        ]);
    }
});

test("use the publisher's thumbnail when set and never invent a release path", async () => {
    mockLoad.mockImplementation(async (id) => ({
        game: {
            id,
            title: id,
            house: true,
            thumbnail: id === "hotfoot" ? "/cover.jpg" : "",
        },
        frame: {
            release: id === "hotfoot" ? "abcdef1234567890" : "../bad-path",
        },
    }));
    const cards = await home();
    expect(cards[1].imageUrls).toEqual(["/cover.jpg"]);
    expect(cards[2].imageUrls).toEqual([]);
});
