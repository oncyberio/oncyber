/** @jest-environment node */
import { loadGameRoute, loadGameRouteBySlug } from "./gameRouteServer";
import { parkDeployment } from "./lunaParkServer";
import {
    registeredGameFrame,
    type PublishedGame,
} from "./publish/publishedGames";

const mockRead = jest.fn();
jest.mock("./gamesPreview", () => ({ gamesPreviewEnabled: () => true }));
jest.mock("./publish/publishedGamesServer", () => ({
    loadRegisteredGame: (...args: unknown[]) => mockRead(...args),
    loadRegisteredGameBySlug: (...args: unknown[]) => mockRead(...args),
}));
jest.mock("@utils/siteUrl", () => ({ searchUrl: (path: string) => path }));

const id = "luna-luna-1987";
const originalEnv = process.env;
afterEach(() => {
    process.env = originalEnv;
    mockRead.mockReset();
});
function deployment(branch: string) {
    const host = "oncyber-git-" + branch + "-oncyber.vercel.app";
    process.env = {
        ...originalEnv,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_TARGET_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: branch,
        VERCEL_BRANCH_URL: host,
        VERCEL_DEPLOYMENT_ID: "dpl_1234567890",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_PULL_REQUEST_ID: "",
        NEXT_PUBLIC_GAMES_PREVIEW: "1",
        GAMES_PREVIEW: "1",
        GAMES_DISABLED: "",
    };
    return { parkHeaders: { host, "x-forwarded-proto": "https" } };
}
function published(release: string) {
    const frame = registeredGameFrame({
        id,
        current: release,
        versions: {
            live: 2,
            rows: [
                {
                    number: 2,
                    release,
                    wasLive: true,
                    hostFeatures: ["commerce", "moments"],
                },
                { number: 3, release: "eeeeeeeeeeeeeeee", hostFeatures: [] },
            ],
        },
    } as PublishedGame);
    return {
        game: {
            id,
            slug: "luna-luna",
            registered: true,
            socialRoom: "oncyber-" + id + "-social-v1",
            saved: {
                river: { scope: "visitor", stateVersion: 1, maxBytes: 128 },
            },
        },
        frame,
    };
}
test("dev-commerce follows the published park on both addresses across promotions and rollbacks", async () => {
    const ask = deployment("dev-commerce");
    expect(parkDeployment(ask.parkHeaders)).toBeNull();
    const live = "7547ebcc08015061";
    for (const release of [live, "abcdef0123456789", live]) {
        const registered = published(release);
        mockRead.mockResolvedValue(registered);
        const normal = await loadGameRoute(id);
        const preview = await loadGameRoute(id, ask);
        expect(preview).toEqual(normal);
        expect(preview?.game).toEqual(registered.game);
        expect(preview?.frame).toEqual({
            source: "hosted",
            release,
            src: "/api/games/releases/" + id + "/" + release + "/index.html",
            hostFeatures: ["commerce", "moments"],
        });
        expect(await loadGameRouteBySlug("luna-luna", ask)).toEqual({
            props: normal,
        });
    }
});

test("dev retains its separate park bundle without live checkout or the published room", async () => {
    const ask = deployment("dev");
    mockRead.mockResolvedValue(published("7547ebcc08015061"));
    const preview = await loadGameRoute(id, ask);
    expect(preview?.frame.source).toBe("branch");
    expect(preview?.frame.hostFeatures).toBeUndefined();
    expect(preview?.game.socialRoom).toContain("--dev-");
});
