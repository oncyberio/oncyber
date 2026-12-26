/** @jest-environment node */
// The `analyze` script sets ANALYSE=true; the config must then add one static
// bundle report per compiler and leave regular builds untouched.

const variables = [
    "ANALYSE",
    "ANALYZE",
    "VERCEL_ENV",
    "VERCEL_TARGET_ENV",
    "GAMES_PREVIEW",
    "VERCEL_GIT_COMMIT_REF",
    "NEXT_PUBLIC_LOBBY_REGIONS",
    "MOMENTS_NETWORK",
    "PRIVY_GAME_WALLET",
    "PRIVY_GAME_ONRAMP",
    "LUNA_SHARED_BUILD",
    "VERCEL",
    "VERCEL_GIT_REPO_OWNER",
    "VERCEL_GIT_REPO_SLUG",
    "VERCEL_GIT_PULL_REQUEST_ID",
    "GAME_SOCIAL_COMMERCE",
    "GAME_TEMPO_MAINNET",
    "PRIVY_GAME_SIGNING_ORIGIN",
    "PRIVY_GAME_SESSION_KEY",
    "PRIVY_GAME_JWT_PRIVATE_KEY",
    "PRIVY_APP_ID",
    "PRIVY_APP_SECRET",
    "PRIVY_TEMPO_APP_ID",
    "PRIVY_TEMPO_APP_SECRET",
    "GAME_TEMPO_SCREEN_KEY",
];
const saved = Object.fromEntries(
    variables.map((name) => [name, process.env[name]])
);

function loadConfig(env) {
    for (const name of variables) delete process.env[name];
    Object.assign(process.env, env);
    let config;
    jest.isolateModules(() => {
        config = require("./next.config.js");
    });
    return config;
}

function compile(config, options) {
    const webpackConfig = {
        plugins: [],
        module: { rules: [] },
        resolve: { alias: {} },
        optimization: {},
    };
    config.webpack(webpackConfig, options);
    return webpackConfig;
}

afterEach(() => {
    for (const name of variables) {
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
    }
});

test("a regular build has no bundle analyzer", () => {
    const config = loadConfig({});
    const built = compile(config, { isServer: false });
    expect(built.plugins).toHaveLength(0);
    // The app's own webpack rules still apply.
    expect(built.module.rules.length).toBeGreaterThan(0);
});

test.each([[{ ANALYSE: "true" }], [{ ANALYZE: "true" }]])(
    "%p writes client, nodejs and edge reports",
    (env) => {
        const config = loadConfig(env);
        const reports = [
            [{ isServer: false }, "./analyze/client.html"],
            [
                { isServer: true, nextRuntime: "nodejs" },
                "../analyze/nodejs.html",
            ],
            [{ isServer: true, nextRuntime: "edge" }, "../analyze/edge.html"],
        ].map(([options, expected]) => {
            const built = compile(config, options);
            expect(built.plugins).toHaveLength(1);
            expect(built.module.rules.length).toBeGreaterThan(0);
            const plugin = built.plugins[0];
            expect(plugin.constructor.name).toBe("BundleAnalyzerPlugin");
            expect(plugin.opts).toMatchObject({
                analyzerMode: "static",
                openAnalyzer: false,
            });
            return [plugin.opts.reportFilename, expected];
        });
        for (const [actual, expected] of reports) expect(actual).toBe(expected);
        // Everything else in the config is unchanged: browser bundles are
        // still minified by Terser, not the SWC minifier.
        const browser = compile(config, { isServer: false, dev: false });
        expect(browser.optimization.minimizer[0].constructor.name).toBe(
            "TerserPlugin"
        );
        expect(typeof config.headers).toBe("function");
    }
);

describe("static file caching", () => {
    // Next's own route loader (it validates the sources and adds the locale
    // prefix) and matcher; the request path carries the default locale.
    const loadCustomRoutes =
        require("next/dist/lib/load-custom-routes").default;
    const {
        getPathMatch,
    } = require("next/dist/shared/lib/router/utils/path-match");
    let headers;
    beforeAll(async () => {
        ({ headers } = await loadCustomRoutes(loadConfig({})));
    });
    const cacheControl = (path) => {
        let value;
        for (const rule of headers) {
            if (!getPathMatch(rule.source)(`/en${path}`)) continue;
            for (const header of rule.headers)
                if (header.key === "Cache-Control") value = header.value;
        }
        return value;
    };
    const IMMUTABLE = "public, max-age=31536000, immutable";
    const REVALIDATED = "public, max-age=3600, stale-while-revalidate=86400";

    test.each([
        ["/lobby/cc0/quaternius-core.c66c3d2a7450.lcp", IMMUTABLE],
        ["/lobby/travel/travel.f7d646d776ff.lcp", IMMUTABLE],
        ["/detect-gpu/3.1.30/d-apple.json", IMMUTABLE],
        ["/lobby/cc0/manifest.json", REVALIDATED],
        ["/lobby/native-avatar-motion.json", REVALIDATED],
        ["/draco/draco_decoder.wasm", REVALIDATED],
        ["/draco/gltf/draco_decoder.js", REVALIDATED],
        ["/basis/basis_transcoder.wasm", REVALIDATED],
        ["/libs/basis/basis_transcoder.js", REVALIDATED],
        ["/fonts/licensed/Aeonik-Regular.otf", REVALIDATED],
        ["/fonts/SpaceGrotesk/SpaceGrotesk-Regular.ttf", REVALIDATED],
        ["/models/room.glb", REVALIDATED],
        ["/envmaps/studio.hdr", REVALIDATED],
        ["/textures/noise.png", REVALIDATED],
    ])("%s", (path, expected) => {
        expect(cacheControl(path)).toBe(expected);
    });

    test.each([
        "/",
        "/rift",
        "/spaces/abc",
        "/studio",
        "/api/exhibit",
        "/ingest/e",
        "/manifest.json",
        "/images/logo.png",
        "/detect-gpu/latest/d-apple.json",
    ])("%s keeps the default (no Cache-Control rule)", (path) => {
        expect(cacheControl(path)).toBeUndefined();
    });
});

test("sandboxed games can fetch the public Regulars without credentials", async () => {
    const headers = await loadConfig({}).headers();
    expect(headers).toContainEqual({
        source: "/models/regulars/:path*",
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
    });
});

test("the console preview links to the builder preview only until the editor ships here", () => {
    const fs = require("fs");
    const exists = fs.existsSync;
    let local = false;
    const spy = jest
        .spyOn(fs, "existsSync")
        .mockImplementation((file) =>
            String(file).endsWith("/pages/create/world.tsx")
                ? local
                : exists(file)
        );
    const href = (env, branch) =>
        loadConfig({ VERCEL_ENV: env, VERCEL_GIT_COMMIT_REF: branch }).env
            .NEXT_PUBLIC_GAME_MAKER_HREF;
    try {
        expect(href("preview", "console-home")).toBe(
            "https://oncyber-git-feat-cloud-world-builder-oncyber.vercel.app/create/world"
        );
        expect(href("production", "console-home")).toBe("");
        expect(href("preview", "dev")).toBe("");
        local = true;
        expect(href("preview", "console-home")).toBe("/create/world");
        expect(href("production", "main")).toBe("/create/world");
    } finally {
        spy.mockRestore();
    }
});

test.each([
    ["preview", "dev-commerce", true, true],
    ["preview", "dev-commerce", false, false],
    ["preview", "dev", true, false],
    ["production", "dev-commerce", true, false],
])(
    "postcard build %s on %s with files %s",
    async (environment, branch, built, enabled) => {
        const fs = require("fs");
        const {
            folder,
            base,
        } = require("./features/games/commerce/moments/preview.json");
        const path = "/game-builds/" + folder;
        const exists = fs.existsSync;
        const spy = jest
            .spyOn(fs, "existsSync")
            .mockImplementation((file) =>
                String(file).endsWith(path + "/index.html")
                    ? built
                    : exists(file)
            );
        const read = fs.readFileSync;
        const manifest = jest
            .spyOn(fs, "readFileSync")
            .mockImplementation((name, ...args) =>
                String(name).endsWith(path + "/network.json")
                    ? '{"version":1,"hosts":[]}'
                    : read(name, ...args)
            );
        try {
            const config = loadConfig({
                LUNA_SHARED_BUILD: "0",
                VERCEL_ENV: environment,
                VERCEL_GIT_COMMIT_REF: branch,
                MOMENTS_NETWORK: "sepolia",
            });
            expect(config.env.NEXT_PUBLIC_GAME_POSTCARD).toBe(
                enabled ? "1" : ""
            );
            expect(config.env.NEXT_PUBLIC_MOMENT_TRIAL).toBe(
                enabled ? "sepolia" : ""
            );
            expect(config.env).not.toHaveProperty("PRIVY_APP_SECRET");
            const replacement = jest.fn();
            compile(config, {
                isServer: true,
                webpack: { NormalModuleReplacementPlugin: replacement },
            });
            // The independent payment adapter stays stubbed on these builds.
            const replaced = (id) =>
                replacement.mock.calls.some(([re]) => re.test(id));
            expect(replaced("@features/games/commerce/mainnet/sdk")).toBe(true);
            if (enabled) {
                expect(replaced("@features/games/commerce/moments/live")).toBe(
                    false
                );
                expect(
                    replaced(
                        "@features/games/commerce/moments/sepolia/endpoint"
                    )
                ).toBe(false);
            } else {
                const [pattern, file] = replacement.mock.calls[0];
                expect(
                    "@features/games/commerce/moments/sepolia/endpoint"
                ).toMatch(pattern);
                expect("@features/games/commerce/moments/live").toMatch(
                    pattern
                );
                expect("@features/games/commerce/checkout").not.toMatch(
                    pattern
                );
                expect(file).toMatch(/disabled\.ts$/);
            }
            const rules = await config.rewrites();
            const preview = (rules.afterFiles || rules).find(
                (r) => r.source === path + "/:asset*"
            );
            expect(preview?.destination).toBe(
                enabled
                    ? "/api/games/releases/luna-luna-1987/" + base + "/:asset*"
                    : undefined
            );
            if (enabled) {
                const policies = (await config.headers()).filter(
                    (r) => r.source === path + "/:path*"
                );
                expect(policies.at(-1).headers[0].value).toContain(
                    "sandbox allow-scripts allow-pointer-lock"
                );
            }
        } finally {
            spy.mockRestore();
            manifest.mockRestore();
        }
    }
);

test.each([
    ["preview", "dev-commerce", "oncyberio", true],
    ["preview", "dev", "oncyberio", false],
    ["preview", "dev-commerce", "other", false],
    ["production", "dev-commerce", "oncyberio", false],
])(
    "shared build on %s %s for %s defaults to hosted assets independently of wallet access",
    async (environment, branch, owner, enabled) => {
        const config = loadConfig({
            VERCEL: "1",
            VERCEL_ENV: environment,
            VERCEL_GIT_COMMIT_REF: branch,
            VERCEL_GIT_REPO_OWNER: owner,
            VERCEL_GIT_REPO_SLUG: "oncyber",
            MOMENTS_NETWORK: "sepolia",
            PRIVY_GAME_WALLET: "moderato",
            PRIVY_GAME_ONRAMP: "moderato-alphausd-sandbox",
        });
        expect(config.env.NEXT_PUBLIC_GAME_PRIVY).toBe(
            enabled ? "moderato-sandbox" : ""
        );
        expect(config.env.NEXT_PUBLIC_GAME_POSTCARD).toBe("");
        expect(config.env.NEXT_PUBLIC_MOMENT_TRIAL).toBe(
            enabled ? "sepolia" : ""
        );
        const rules = await config.rewrites();
        expect(
            (rules.afterFiles || rules).some((r) =>
                r.source.includes("luna-postcard-")
            )
        ).toBe(false);
    }
);
describe("which arena a preview plays on", () => {
    const names = [
        "VERCEL_ENV",
        "VERCEL_GIT_COMMIT_REF",
        "NEXT_PUBLIC_ARENA_URL",
    ];
    const before = Object.fromEntries(names.map((n) => [n, process.env[n]]));
    const arena = (env) => {
        for (const name of names) delete process.env[name];
        return loadConfig(env).env.NEXT_PUBLIC_ARENA_URL;
    };
    afterEach(() => {
        for (const name of names) {
            if (before[name] === undefined) delete process.env[name];
            else process.env[name] = before[name];
        }
    });

    test.each(["dev", "dev-commerce", "console-home", "games-dev"])(
        "a %s preview uses the Paris arena",
        (branch) => {
            expect(
                arena({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: branch })
            ).toBe("https://oncyber-arena.fly.dev");
        }
    );

    test("production and other previews keep the environment's arena", () => {
        expect(
            arena({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "dev" })
        ).toBe("");
        expect(
            arena({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "some-pr" })
        ).toBe("");
        expect(
            arena({
                VERCEL_ENV: "preview",
                VERCEL_GIT_COMMIT_REF: "dev",
                NEXT_PUBLIC_ARENA_URL: "https://example.test",
            })
        ).toBe("https://example.test");
    });
});

describe("the Party lobby", () => {
    const preview = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "dev" };
    const regions = (env) => loadConfig(env).env.NEXT_PUBLIC_LOBBY_REGIONS;

    test("the dev preview joins its own shared world", () => {
        expect(JSON.parse(regions(preview))).toEqual([
            {
                id: "dev",
                httpUrl: "https://oncyber-lobby-dev.fly.dev",
                protocol: 2,
            },
        ]);
    });

    test("production, local builds and other previews keep their lobby", () => {
        expect(regions({})).toBe("");
        expect(regions({ ...preview, VERCEL_ENV: "production" })).toBe("");
        expect(regions({ ...preview, VERCEL_GIT_COMMIT_REF: "some-pr" })).toBe(
            ""
        );
        const configured =
            '[{"id":"eu","httpUrl":"https://lobby.example.test"}]';
        expect(
            regions({ ...preview, NEXT_PUBLIC_LOBBY_REGIONS: configured })
        ).toBe(configured);
    });
});

test("the Privy game wallet and sandbox funding require separate preview flags", () => {
    const preview = {
        LUNA_SHARED_BUILD: "1",
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        MOMENTS_NETWORK: "sepolia",
    };
    expect(loadConfig(preview).env.NEXT_PUBLIC_GAME_PRIVY).toBe("");
    expect(
        loadConfig({
            ...preview,
            PRIVY_GAME_ONRAMP: "moderato-alphausd-sandbox",
        }).env.NEXT_PUBLIC_GAME_PRIVY
    ).toBe("");
    expect(
        loadConfig({
            ...preview,
            PRIVY_GAME_WALLET: "moderato",
            PRIVY_GAME_ONRAMP: "production",
        }).env.NEXT_PUBLIC_GAME_PRIVY
    ).toBe("moderato");
});

test("the social wallet is opt-in only on the trusted commerce branch", () => {
    const preview = {
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        GAME_SOCIAL_COMMERCE: "sandbox",
    };
    const flag = (override) =>
        loadConfig({ ...preview, ...override }).env.NEXT_PUBLIC_SOCIAL_COMMERCE;
    expect(flag({})).toBe("sandbox");
    expect(flag({ GAME_SOCIAL_COMMERCE: "" })).toBe("");
    expect(flag({ VERCEL_GIT_PULL_REQUEST_ID: "18" })).toBe("");
    expect(flag({ VERCEL_GIT_REPO_OWNER: "other" })).toBe("");
    expect(flag({ VERCEL_ENV: "production" })).toBe("");
    expect(flag({ VERCEL_GIT_COMMIT_REF: "dev" })).toBe("");
});

test("only the selected owned commerce preview can enable Tempo", () => {
    const preview = {
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        PRIVY_GAME_SIGNING_ORIGIN:
            "https://oncyber-git-dev-commerce-oncyber.vercel.app",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
    };
    const network = (flags) =>
        loadConfig({ ...preview, ...flags }).env.NEXT_PUBLIC_GAME_COMMERCE;
    expect(network({})).toBe("mainnet");
    const wallet = loadConfig(preview);
    expect(wallet.experimental.webpackMemoryOptimizations).toBe(true);
    const client = compile(wallet, { isServer: false });
    expect(client.optimization.minimizer[0].options.parallel).toBe(1);
    for (const flags of [
        { VERCEL: "" },
        { PRIVY_GAME_SIGNING_ORIGIN: "" },
        { PRIVY_GAME_SIGNING_ORIGIN: "https://www.oncyber.com" },
        { PRIVY_GAME_SIGNING_ORIGIN: "https://attacker.test" },
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { VERCEL_GIT_REPO_SLUG: "other" },
        { VERCEL_GIT_PULL_REQUEST_ID: "43" },
        { GAME_TEMPO_MAINNET: "off" },
    ])
        expect(network(flags)).toBe("");
});

test("dev signs payments only once it is selected and fully configured", () => {
    const site = "https://oncyber-git-dev-oncyber.vercel.app";
    const ready = {
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        PRIVY_GAME_SIGNING_ORIGIN: site,
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        PRIVY_TEMPO_APP_SECRET: "server-secret",
        PRIVY_GAME_JWT_PRIVATE_KEY: "private-signer",
        PRIVY_GAME_SESSION_KEY: "test-session-key".repeat(3),
    };
    const flags = (overrides) => {
        const { env } = loadConfig({ ...ready, ...overrides });
        expect(JSON.stringify(env)).not.toMatch(
            /server-secret|private-signer|test-session-key/
        );
        return [
            env.NEXT_PUBLIC_GAME_COMMERCE,
            env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED,
            env.NEXT_PUBLIC_GAME_TEMPO_ORIGIN,
            env.NEXT_PUBLIC_GAME_CHECKOUT_HOST,
        ];
    };
    expect(flags({})).toEqual(["mainnet", "1", site, ""]);
    for (const off of [
        { PRIVY_GAME_SIGNING_ORIGIN: "" },
        { PRIVY_GAME_SIGNING_ORIGIN: site + "/" },
        { PRIVY_TEMPO_APP_ID: "wrong-app" },
        { PRIVY_TEMPO_APP_SECRET: "" },
        { PRIVY_GAME_JWT_PRIVATE_KEY: " " },
        { PRIVY_GAME_SESSION_KEY: "short" },
        { PRIVY_GAME_WALLET: "off" },
        { GAME_TEMPO_MAINNET: "off" },
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { VERCEL_GIT_PULL_REQUEST_ID: "7" },
        // A fork's branch called dev, at the fork's own address.
        {
            VERCEL_GIT_PULL_REQUEST_ID: "7",
            VERCEL_BRANCH_URL:
                "oncyber-git-fork-someone-dev-oncyber.vercel.app",
        },
    ])
        expect(flags(off)).toEqual(["", "", "", ""]);
    // dev's own pull request into main leaves its shop open.
    const release = {
        VERCEL_GIT_PULL_REQUEST_ID: "7",
        VERCEL_BRANCH_URL: "oncyber-git-dev-oncyber.vercel.app",
    };
    expect(flags(release)).toEqual(["mainnet", "1", site, ""]);
    expect(
        flags({ ...release, VERCEL_GIT_COMMIT_REF: "feature/shop" })
    ).toEqual(["", "", "", ""]);
    // One site signs at a time: the others open its checkout in a window.
    for (const ref of ["dev-commerce", "feature/shop"])
        expect(flags({ VERCEL_GIT_COMMIT_REF: ref })).toEqual([
            "",
            "",
            "",
            site,
        ]);
    // Postcards need the visitor app's keys, and dev builds without them.
    const trial = (overrides) =>
        loadConfig({ ...ready, ...overrides }).env.NEXT_PUBLIC_MOMENT_TRIAL;
    const visitor = { PRIVY_APP_ID: "visitor", PRIVY_APP_SECRET: "secret" };
    expect(trial({})).toBe("");
    expect(trial(visitor)).toBe("sepolia");
    expect(trial({ ...visitor, PRIVY_GAME_SIGNING_ORIGIN: "" })).toBe("");
});

test("other owned previews can open the selected checkout without a local signer or SDK", () => {
    const preview = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
    const production = "https://www.oncyber.com";
    const branch = {
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "feature/shop",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        PRIVY_GAME_SIGNING_ORIGIN: preview,
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
    };
    const host = (overrides) =>
        loadConfig({ ...branch, ...overrides }).env
            .NEXT_PUBLIC_GAME_CHECKOUT_HOST;
    for (const [ref, origin] of [
        ["feature/shop", preview],
        ["dev", preview],
        ["dev", production],
        ["dev-commerce", production],
    ]) {
        const config = loadConfig({
            ...branch,
            VERCEL_GIT_COMMIT_REF: ref,
            PRIVY_GAME_SIGNING_ORIGIN: origin,
        });
        expect(config.env).toMatchObject({
            NEXT_PUBLIC_GAME_CHECKOUT_HOST: origin,
            NEXT_PUBLIC_GAME_COMMERCE: "",
            NEXT_PUBLIC_GAME_TEMPO_EMBEDDED: "",
            NEXT_PUBLIC_GAME_TEMPO_ORIGIN: "",
            NEXT_PUBLIC_GAME_TEMPO_SCREEN: "",
        });
        const replacement = jest.fn();
        compile(config, {
            isServer: true,
            webpack: { NormalModuleReplacementPlugin: replacement },
        });
        for (const id of [
            "mainnet/sdk",
            "moments/sepolia/EmbeddedTempo",
            "moments/sepolia/embeddedEndpoint",
        ])
            expect(
                replacement.mock.calls.some(([re]) =>
                    re.test("@features/games/commerce/" + id)
                )
            ).toBe(true);
    }
    expect(host({ PRIVY_GAME_WALLET: "tempo-mainnet" })).toBe(preview);
    for (const overrides of [
        { VERCEL: "" },
        { VERCEL_ENV: "production" },
        { VERCEL_ENV: "development" },
        { VERCEL_TARGET_ENV: "staging" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { VERCEL_GIT_REPO_SLUG: "other" },
        { VERCEL_GIT_PULL_REQUEST_ID: "123" },
        { VERCEL_GIT_COMMIT_REF: "" },
        { VERCEL_GIT_COMMIT_REF: "  " },
        { VERCEL_GIT_COMMIT_REF: "dev-commerce" },
        {
            VERCEL_GIT_COMMIT_REF: "main",
            PRIVY_GAME_SIGNING_ORIGIN: production,
        },
        { PRIVY_GAME_SIGNING_ORIGIN: "" },
        { PRIVY_GAME_SIGNING_ORIGIN: preview + "/" },
        { PRIVY_GAME_SIGNING_ORIGIN: production + ".example.org" },
        { PRIVY_TEMPO_APP_ID: "" },
        { PRIVY_TEMPO_APP_ID: "other-app" },
        { PRIVY_GAME_WALLET: "moderato" },
        { PRIVY_GAME_WALLET: "off" },
        { GAME_TEMPO_MAINNET: "off" },
        { GAMES_PREVIEW: "0" },
        { LUNA_SHARED_BUILD: "0" },
    ])
        expect(host(overrides)).toBe("");
});

test("signed-in players keep the embedded checkout even during preview configuration", () => {
    const preview = {
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        PRIVY_GAME_SIGNING_ORIGIN:
            "https://oncyber-git-dev-commerce-oncyber.vercel.app",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
    };
    const visitor = {
        PRIVY_APP_ID: "visitor-app",
        PRIVY_APP_SECRET: "private-visitor",
    };
    const providers = {
        PRIVY_GAME_WALLET: "tempo-mainnet",
        PRIVY_TEMPO_APP_ID: "live-app",
        PRIVY_TEMPO_APP_SECRET: "private-privy",
        GAME_TEMPO_SCREEN_KEY: "private-screen",
    };
    function flags(overrides) {
        const { env } = loadConfig({ ...preview, ...overrides });
        expect(JSON.stringify(env)).not.toMatch(
            /visitor-app|live-app|private-visitor|private-privy|private-screen/
        );
        return [
            env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED,
            env.NEXT_PUBLIC_GAME_TEMPO_SCREEN,
        ];
    }
    expect(flags({})).toEqual(["1", ""]);
    expect(flags(visitor)).toEqual(["1", ""]);
    expect(flags({ ...visitor, MOMENTS_NETWORK: "off" })).toEqual(["1", ""]);
    expect(flags({ ...visitor, PRIVY_GAME_WALLET: "tempo-mainnet" })).toEqual([
        "1",
        "",
    ]);
    expect(flags(providers)).toEqual(["1", "1"]);
    expect(flags({ ...visitor, ...providers })).toEqual(["1", "1"]);
    for (const overrides of [
        { PRIVY_GAME_WALLET: "moderato" },
        { PRIVY_GAME_WALLET: "off" },
        { PRIVY_GAME_WALLET: "unknown" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_REPO_OWNER: "other" },
        { VERCEL_GIT_REPO_SLUG: "other" },
        { VERCEL_GIT_PULL_REQUEST_ID: "123" },
        { VERCEL_ENV: "production" },
        { GAME_TEMPO_MAINNET: "off" },
    ])
        expect(flags({ ...visitor, ...overrides })).toEqual(["", ""]);
    expect(flags({ ...providers, GAME_TEMPO_MAINNET: "off" })).toEqual([
        "",
        "",
    ]);
    expect(flags({ ...providers, VERCEL_ENV: "production" })).toEqual(["", ""]);
    expect(flags({ ...providers, VERCEL_GIT_PULL_REQUEST_ID: "123" })).toEqual([
        "",
        "",
    ]);
});

test("one shared selector enables only the trusted site, never a preview of main", () => {
    const production = "https://www.oncyber.com";
    const preview = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
    const release = {
        VERCEL: "1",
        VERCEL_ENV: "production",
        VERCEL_GIT_COMMIT_REF: "main",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        PRIVY_GAME_SIGNING_ORIGIN: production,
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        PRIVY_TEMPO_APP_SECRET: "server-secret",
        PRIVY_GAME_JWT_PRIVATE_KEY: "private-signer",
        PRIVY_GAME_SESSION_KEY: "test-session-key".repeat(3),
    };
    const flags = (overrides) => {
        const { env } = loadConfig({ ...release, ...overrides });
        expect(JSON.stringify(env)).not.toMatch(
            /server-secret|private-signer|test-session-key/
        );
        expect(env.NEXT_PUBLIC_GAME_PRIVY).toBe("");
        expect(env.NEXT_PUBLIC_MOMENT_TRIAL).toBe("");
        expect(env.NEXT_PUBLIC_GAME_POSTCARD).toBe("");
        return [
            env.NEXT_PUBLIC_GAME_COMMERCE,
            env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED,
            env.NEXT_PUBLIC_GAME_TEMPO_ORIGIN,
        ];
    };
    expect(flags({})).toEqual(["mainnet", "1", production]);
    // Neither a merge with the preview settings nor a partial cutover
    // should enable a real payment on main.
    for (const override of [
        { PRIVY_GAME_SIGNING_ORIGIN: preview },
        { PRIVY_GAME_SIGNING_ORIGIN: production + "/" },
        { PRIVY_GAME_SIGNING_ORIGIN: "https://www.oncyber.com.example.org" },
        { PRIVY_GAME_SIGNING_ORIGIN: "" },
        { PRIVY_TEMPO_APP_ID: "wrong-app" },
        { PRIVY_TEMPO_APP_SECRET: " " },
        { PRIVY_GAME_JWT_PRIVATE_KEY: "" },
        { PRIVY_GAME_SESSION_KEY: "" },
        { PRIVY_GAME_WALLET: "off" },
        { GAME_TEMPO_MAINNET: "off" },
        { VERCEL_ENV: "preview" },
        { VERCEL_GIT_REPO_OWNER: "other" },
        { VERCEL_GIT_REPO_SLUG: "other" },
        { VERCEL_GIT_PULL_REQUEST_ID: "56" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_COMMIT_REF: "dev-commerce" },
        {
            VERCEL_ENV: "preview",
            VERCEL_GIT_COMMIT_REF: "feature",
            PRIVY_GAME_SIGNING_ORIGIN: preview,
        },
    ])
        expect(flags(override)).toEqual(["", "", ""]);
});

// A browser list the compiler doesn't know makes it write ES5. Asked in a
// plain Node process, with Next's own helpers.
it.each(["development", "production"])(
    "compiles %s code for browsers that have BigInt powers",
    (environment) => {
        const script = `
            const { getSupportedBrowsers } = require("next/dist/build/utils");
            const swc = require("next/dist/build/swc");
            const targets = getSupportedBrowsers(
                process.cwd(),
                ${environment === "development"}
            );
            swc.loadBindings()
                .then(() => swc.transform("a ** b", { env: { targets } }))
                .then(({ code }) => process.stdout.write(code));
        `;
        const code = require("child_process").execFileSync(
            process.execPath,
            ["-e", script],
            { cwd: __dirname, encoding: "utf8" }
        );
        expect(code.trim()).toBe("a ** b;");
    }
);
