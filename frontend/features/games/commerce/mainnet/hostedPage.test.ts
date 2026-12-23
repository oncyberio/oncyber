/** @jest-environment node */
import { parse } from "cookie";
import { gameLoginCookie } from "@utils/auth/gameLogin";
import { getServerSideProps } from "../../../../pages/games/luna-luna-1987/checkout";
import { ORIGIN } from "./terms";
import { tempoAppId } from "./serverConfig";

jest.mock("@components/context/UserContext", () => ({}));
jest.mock("../CommerceSignIn", () => ({}));
jest.mock("./MainnetCheckout", () => ({}));
jest.mock("./CheckoutBrand", () => ({}));
const mockRoute = jest.fn();
const mockVisitor = jest.fn();
jest.mock("@features/games/gameRouteServer", () => ({
    loadGameRoute: (...args: unknown[]) => mockRoute(...args),
}));
jest.mock("@utils/serverside/BasicServerSideProps", () => ({
    BasicServerSideProps: () => mockVisitor,
}));

const park = "luna-luna-1987";
const frame = {
    source: "hosted",
    release: "published",
    src: `/api/games/releases/${park}/published/index.html`,
    hostFeatures: ["commerce"],
};
const route = {
    game: { id: park, registered: true },
    frame,
    killSwitch: { paused: false },
};
const visitor = {
    props: { authenticated: true, userId: "user", token: "site-token" },
};
const host = new URL(ORIGIN).host;
const env = process.env;
const setHeader = jest.fn();
function page({ method = "GET", site = host, query = {}, cookies = {} } = {}) {
    return getServerSideProps({
        req: { method, headers: { host: site }, cookies },
        query,
        res: { setHeader },
    } as any);
}
beforeEach(() => {
    process.env = {
        ...env,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_PULL_REQUEST_ID: "",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        GAME_TEMPO_MAINNET: "",
        LUNA_SHARED_BUILD: "1",
        PRIVY_GAME_WALLET: "tempo-mainnet",
        PRIVY_GAME_SIGNING_ORIGIN: ORIGIN,
        PRIVY_TEMPO_APP_ID: tempoAppId,
        PRIVY_TEMPO_APP_SECRET: "app",
        PRIVY_GAME_JWT_PRIVATE_KEY: "signer",
        PRIVY_GAME_SESSION_KEY: "x".repeat(32),
    };
    jest.clearAllMocks();
    mockRoute.mockResolvedValue(route);
    mockVisitor.mockResolvedValue(visitor);
});
afterEach(() => {
    process.env = env;
});

test("only the selected host serves a fixed review with no caller-supplied terms", async () => {
    const fields = [
        "account",
        "product",
        "recipient",
        "price",
        "chain",
        "draft",
        "version",
    ];
    const denied = { notFound: true };
    for (const field of fields)
        expect(await page({ query: { [field]: "override" } })).toEqual(denied);
    expect(await page({ site: "other.vercel.app" })).toEqual(denied);
    expect(await page({ method: "POST" })).toEqual(denied);
    process.env.VERCEL_GIT_COMMIT_REF = "dev";
    expect(await page()).toEqual(denied);
    expect(mockRoute).not.toHaveBeenCalled();
});

test("the registered park must currently serve its promoted commerce release", async () => {
    for (const record of [
        null,
        { ...route, game: { id: park, registered: false } },
        { ...route, game: { id: "another", registered: true } },
        { ...route, killSwitch: { paused: true } },
        ...[
            { preview: "draft" },
            { source: "committed" },
            { release: "old" },
            { hostFeatures: [] },
        ].map((patch) => ({ ...route, frame: { ...frame, ...patch } })),
    ]) {
        mockRoute.mockResolvedValueOnce(record);
        expect(await page()).toEqual({ notFound: true });
    }
    expect(mockVisitor).not.toHaveBeenCalled();
});

test("missing app or signing secrets pause checkout before session lookup", async () => {
    for (const key of [
        "PRIVY_TEMPO_APP_SECRET",
        "PRIVY_GAME_SESSION_KEY",
        "PRIVY_GAME_JWT_PRIVATE_KEY",
    ]) {
        const value = process.env[key];
        delete process.env[key];
        expect(await page()).toEqual({ props: { paused: true } });
        process.env[key] = value;
    }
    expect(mockVisitor).not.toHaveBeenCalled();
});

test("only a wallet-bound login can populate this private, top-level page", async () => {
    const proof = gameLoginCookie(
        { host, origin: ORIGIN, "sec-fetch-site": "same-origin" },
        "user",
        "site-token",
        { owner: "user", type: "web2" }
    );
    const cookies = {
        _CCA: "user",
        user: "site-token",
        ...parse(proof.split(";")[0]),
    };
    expect(await page({ cookies })).toEqual(visitor);
    expect(mockRoute).toHaveBeenCalledWith(park);
    expect(setHeader).toHaveBeenCalledWith("X-Frame-Options", "DENY");
    expect(setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    expect(setHeader).toHaveBeenCalledWith(
        "Content-Security-Policy",
        "frame-ancestors 'none'"
    );
    expect(setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
    const loggedOut = { props: { authenticated: false } };
    expect(await page({ cookies: { ...cookies, user: "different" } })).toEqual(
        loggedOut
    );
    mockVisitor.mockResolvedValueOnce(loggedOut);
    expect(await page({ cookies })).toEqual(loggedOut);
});
