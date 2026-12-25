import { renderToStaticMarkup } from "react-dom/server";
import LandingCarousel from "../../../pages/landing-carousel";
import type { LandingPageProps } from "../types";

let mockGames = true;
let mockQuery = {};
jest.mock("next/router", () => ({ useRouter: () => ({ query: mockQuery }) }));
jest.mock(
    "next/head",
    () =>
        ({ children }) =>
            children
);
jest.mock("@features/games/gamesPreview", () => ({
    gamesPreviewEnabled: () => mockGames,
}));
jest.mock("@features/landing-carousel", () => () => null);
jest.mock("@components/layouts/headers", () => ({ HOME_TITLE: "Oncyber" }));
jest.mock("@components/seo/ProfileSeo", () => () => <title>Profile</title>);
jest.mock("@utils/serverside/landingServerSideProps", () => ({}));
jest.mock("../coverPreloads", () => ({
    consoleCovers: () => [],
    firstScreenCovers: () => [],
}));

const game = { title: "Park", room: "game", href: "/games/park" };
const gallery = { title: "Art", href: "/art" };
function render(query = {}, enabled = true) {
    mockQuery = query;
    mockGames = enabled;
    const props = {
        consoleGames: [game],
        initialFeed: { cards: [gallery, { ...game, title: "Duplicate" }] },
        profile: { username: "artist" },
    } as LandingPageProps;
    return renderToStaticMarkup(<LandingCarousel {...props} />);
}

test("home describes the console in search and share tags and lists its public games first", () => {
    const html = render();
    expect(html.match(/Play browser games/g)).toHaveLength(3);
    expect(html).toMatch(/"name":"Park".*"name":"Art"/);
    expect(html).not.toContain("Duplicate");
});

test("disabled games, filtered discovery and profiles keep their own metadata", () => {
    expect(render({}, false)).not.toMatch(/Play browser games|\/games\/park/);
    expect(render({ q: "art" })).not.toContain("Play browser games");
    expect(render({ profile: "artist" })).toBe("<title>Profile</title>");
});
