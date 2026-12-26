/** @jest-environment node */
import {
    loadGameRoute,
    loadGameRouteBySlug,
    parkRequestHeaders,
} from "./gameRouteServer";
import { parkDeployment } from "./lunaParkServer";
import {
    isLunaBirdsFrame,
    LUNA_BIRDS_RELEASE as birds,
    LUNA_DEV_RELEASE,
} from "./lunaBirdsRelease";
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
const version = 3;
const live = "7547ebcc08015061";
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
        LUNA_SHARED_BUILD: "1",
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
test("other previews still follow promotions and rollbacks on both addresses", async () => {
    const ask = deployment("unrelated");
    expect(parkDeployment(ask.parkHeaders)).toBeNull();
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

test("console-home uses dev's park, saves and multiplayer rooms without enabling checkout", async () => {
    mockRead.mockResolvedValue(published(live));
    const dev = await loadGameRoute(id, deployment("dev"));
    const { parkHeaders } = deployment("console-home");
    process.env.PRIVY_GAME_SIGNING_ORIGIN =
        "https://oncyber-git-dev-oncyber.vercel.app";
    const ask = { parkHeaders: parkRequestHeaders({}, parkHeaders) };
    const page = await loadGameRoute(id, ask);
    expect(page).toEqual(dev);
    expect(await loadGameRouteBySlug("luna-luna", ask)).toEqual({ props: dev });
    expect(page.frame.hostFeatures).toBeUndefined();
    expect(isLunaBirdsFrame(page.frame)).toBe(false);
    expect(parkRequestHeaders({ privyTest: "1" }, parkHeaders)).toBeUndefined();
    const build = parkDeployment({ ...parkHeaders, origin: "null" });
    expect(build).toMatchObject({
        release: LUNA_DEV_RELEASE,
        origin: "https://" + parkHeaders.host,
    });
    expect(page.frame.src).toBe(build.root + "index.html");
});

test("console-home falls back to the published park unless its own preview is verified and enabled", async () => {
    mockRead.mockResolvedValue(published(live));
    for (const change of [
        { VERCEL_TARGET_ENV: "" },
        { VERCEL_BRANCH_URL: "" },
        { VERCEL_GIT_PULL_REQUEST_ID: "55" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { LUNA_SHARED_BUILD: "0" },
    ]) {
        const ask = deployment("console-home");
        Object.assign(process.env, change);
        expect(parkDeployment(ask.parkHeaders)).toBeNull();
        expect((await loadGameRoute(id, ask)).frame.release).toBe(live);
    }
    const dev = deployment("dev");
    const { parkHeaders } = deployment("console-home");
    expect(parkDeployment(dev.parkHeaders)).toBeNull();
    expect(
        parkDeployment({
            ...parkHeaders,
            "x-forwarded-host": dev.parkHeaders.host,
        })
    ).toBeNull();
    expect((await loadGameRoute(id, dev)).frame.release).toBe(live);
});

test("dev's own park sells while dev's address signs payments, in the same room", async () => {
    mockRead.mockResolvedValue(published(live));
    const plain = await loadGameRoute(id, deployment("dev"));
    const ask = deployment("dev");
    Object.assign(process.env, {
        PRIVY_GAME_SIGNING_ORIGIN: "https://" + ask.parkHeaders.host,
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        PRIVY_TEMPO_APP_SECRET: "secret",
        PRIVY_GAME_JWT_PRIVATE_KEY: "signer",
        PRIVY_GAME_SESSION_KEY: "k".repeat(32),
    });
    const shop = await loadGameRoute(id, ask);
    expect(isLunaBirdsFrame(plain.frame)).toBe(false);
    expect(isLunaBirdsFrame(shop.frame)).toBe(true);
    expect(shop).toEqual({
        ...plain,
        frame: { ...plain.frame, hostFeatures: ["commerce", "moments"] },
    });
    expect(parkRequestHeaders({ privyTest: "1" }, ask.parkHeaders)).toBe(
        ask.parkHeaders
    );
    // A live release without the shop leaves dev its park, free to play.
    const { game, frame } = published(live);
    mockRead.mockResolvedValue({ game, frame: { ...frame, hostFeatures: [] } });
    expect(await loadGameRoute(id, ask)).toEqual(plain);
});

test("dev's pull request into main leaves its park and its shop open", async () => {
    mockRead.mockResolvedValue(published(live));
    const ask = deployment("dev");
    Object.assign(process.env, {
        PRIVY_GAME_SIGNING_ORIGIN: "https://" + ask.parkHeaders.host,
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        PRIVY_TEMPO_APP_SECRET: "secret",
        PRIVY_GAME_JWT_PRIVATE_KEY: "signer",
        PRIVY_GAME_SESSION_KEY: "k".repeat(32),
    });
    const shop = await loadGameRoute(id, ask);
    expect(isLunaBirdsFrame(shop.frame)).toBe(true);
    process.env.VERCEL_GIT_PULL_REQUEST_ID = "120";
    expect(await loadGameRoute(id, ask)).toEqual(shop);
    // Anybody else's branch called dev has its own address.
    process.env.VERCEL_BRANCH_URL =
        "oncyber-git-fork-someone-dev-oncyber.vercel.app";
    expect(parkDeployment(ask.parkHeaders)).toBeNull();
    expect((await loadGameRoute(id, ask)).frame.release).toBe(live);
});

test("the page and API agree on the reviewed park and keep it isolated across live promotions", async () => {
    const { parkHeaders } = deployment("dev-commerce");
    expect(parkDeployment(parkHeaders)).toEqual({
        deployment: "dpl_1234567890",
        release: birds,
        origin: "https://" + parkHeaders.host,
        root: `/api/luna-park/dpl_1234567890/${birds}/`,
    });
    const room = id + "--dev-commerce-" + birds;
    for (const query of [{}, { privyTest: "1" }]) {
        const registered = published(
            query.privyTest ? "dddddddddddddddd" : live
        );
        mockRead.mockResolvedValue(registered);
        const ask = { parkHeaders: parkRequestHeaders(query, parkHeaders) };
        const page = await loadGameRoute(id, ask);
        expect(isLunaBirdsFrame(page.frame)).toBe(true);
        expect(page.frame).toEqual({
            source: "branch",
            release: birds,
            branchRoom: room,
            savedNamespace: id + "--dev-commerce",
            src: `/api/luna-park/dpl_1234567890/${birds}/index.html`,
            hostFeatures: ["commerce", "moments"],
        });
        expect(page.game).toMatchObject({
            room: null,
            relay: false,
            together: true,
            socialRoom: "oncyber-" + room + "-social-v1",
            saved: registered.game.saved,
        });
        expect(await loadGameRouteBySlug("luna-luna", ask)).toEqual({
            props: page,
        });
    }
    expect(mockRead).toHaveBeenCalledTimes(4);
});

test("the exact alias and preview ref still work without optional Vercel annotations", () => {
    const { parkHeaders } = deployment("dev-commerce");
    delete process.env.VERCEL_TARGET_ENV;
    delete process.env.VERCEL_BRANCH_URL;
    delete process.env.LUNA_SHARED_BUILD;
    expect(
        parkDeployment({
            ...parkHeaders,
            "x-forwarded-host": parkHeaders.host,
            origin: "null",
        })?.release
    ).toBe(birds);
});

test("a different frame can never use the reviewed park's grants", async () => {
    mockRead.mockResolvedValue(published(live));
    const { frame } = await loadGameRoute(id, deployment("dev-commerce"));
    expect(isLunaBirdsFrame(frame)).toBe(true);
    expect(isLunaBirdsFrame()).toBe(false);
    for (const change of [
        { source: "hosted" as const },
        { preview: version },
        { release: live },
        { src: frame.src + "?draft" },
        { src: "https://example.org" + frame.src },
        { src: frame.src.replace("dpl_1234567890", "dpl_short") },
        { src: frame.src.replace("dpl_1234567890", "../dpl_1234567890") },
        { src: frame.src.replace(birds, live) },
        { savedNamespace: id },
        { branchRoom: id },
        { hostFeatures: undefined },
        { hostFeatures: ["commerce" as const] },
    ])
        expect(isLunaBirdsFrame({ ...frame, ...change })).toBe(false);
});

test("a delisted park or missing live declaration cannot activate the branch", async () => {
    const ask = deployment("dev-commerce");
    for (const hostFeatures of [undefined, [], ["moments"], ["commerce"]]) {
        const { game, frame } = published(live);
        mockRead.mockResolvedValue({ game, frame: { ...frame, hostFeatures } });
        expect((await loadGameRoute(id, ask)).frame.release).toBe(live);
    }
    mockRead.mockResolvedValue(null);
    expect(await loadGameRoute(id, ask)).toBeNull();
    expect(await loadGameRouteBySlug("luna-luna", ask)).toBeNull();
});

test("the park and both releases retain their kill switches", async () => {
    mockRead.mockResolvedValue(published(live));
    const ask = deployment("dev-commerce");
    for (const disabled of [id, id + "@" + live, id + "@" + birds]) {
        process.env.GAMES_DISABLED = disabled;
        expect((await loadGameRoute(id, ask)).killSwitch.paused).toBe(true);
    }
});

test("only the exact deployment on its own alias may select the reviewed room", async () => {
    mockRead.mockResolvedValue(published(live));
    for (const change of [
        { VERCEL: "" },
        { VERCEL_DEPLOYMENT_ID: "dpl_1" },
        { VERCEL_DEPLOYMENT_ID: "dpl_1234567890/extra" },
        { VERCEL_ENV: "production" },
        { VERCEL_TARGET_ENV: "production" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { VERCEL_GIT_REPO_SLUG: "other" },
        { VERCEL_GIT_COMMIT_REF: "main" },
        { VERCEL_BRANCH_URL: "example.org" },
        { VERCEL_GIT_PULL_REQUEST_ID: "55" },
        { GAMES_PREVIEW: "0" },
        { NEXT_PUBLIC_GAMES_PREVIEW: "" },
        { LUNA_SHARED_BUILD: "0" },
    ]) {
        const ask = deployment("dev-commerce");
        Object.assign(process.env, change);
        expect(parkDeployment(ask.parkHeaders)).toBeNull();
        expect((await loadGameRoute(id, ask)).frame.release).toBe(live);
    }
    const { parkHeaders } = deployment("dev-commerce");
    for (const change of [
        { host: "www.oncyber.com" },
        { origin: "https://example.org" },
        { "x-forwarded-host": "example.org" },
        { "x-forwarded-proto": "http" },
    ]) {
        const ask = { parkHeaders: { ...parkHeaders, ...change } };
        expect(parkDeployment(ask.parkHeaders)).toBeNull();
        expect((await loadGameRoute(id, ask)).frame.release).toBe(live);
    }
});

test("explicit routes and editable builds do not become the reviewed room", async () => {
    mockRead.mockResolvedValue(published(live));
    const { parkHeaders } = deployment("dev-commerce");
    for (const key of ["version", "park", "dev", "draft", "live"]) {
        expect(parkRequestHeaders({ [key]: "1" }, parkHeaders)).toBeUndefined();
    }
    for (const override of [{ draft: true }, { dev: "" }]) {
        const page = await loadGameRoute(id, { parkHeaders, ...override });
        expect(page.frame.release).toBe(live);
    }
    const direct = published(birds);
    mockRead.mockResolvedValue({
        game: direct.game,
        frame: { ...direct.frame, preview: version, hostFeatures: undefined },
    });
    const page = await loadGameRoute(id, {
        parkHeaders,
        version: String(version),
    });
    expect(page.frame.preview).toBe(version);
    expect(isLunaBirdsFrame(page.frame)).toBe(false);
    const dev = deployment("dev");
    expect(
        parkRequestHeaders({ privyTest: "1" }, dev.parkHeaders)
    ).toBeUndefined();
});
