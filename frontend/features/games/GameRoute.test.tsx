/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { nodeEnv } from "@env";
import GameRoute from "./GameRoute";

let mockQuery = {};
jest.mock("next/router", () => ({ useRouter: () => ({ query: mockQuery }) }));

// The head's tags, where the test can read them.
jest.mock("next/head", () => ({
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => (
        <div data-head>{children}</div>
    ),
}));
jest.mock("./GamePage", () => ({
    __esModule: true,
    default: ({ game, frame, liveMode }: any) => (
        <div data-game={game.id} data-frame={frame.src} data-mode={liveMode} />
    ),
}));
jest.mock("./interface/GameDeviceGate", () => ({
    __esModule: true,
    default: ({ children }: any) => <>{children}</>,
}));
jest.mock("./health/GameKillSwitchGate", () => ({
    __esModule: true,
    default: ({ children, killSwitch }: any) =>
        killSwitch.paused ? <p>paused</p> : <>{children}</>,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const game: any = { id: "sky", title: "Sky Run", slug: "sky-run" };
const frame: any = { src: "/game-builds/sky/index.html", release: null };

test.each(["luna-luna-1987", "birdwatching"])(
    "switching a %s draft to the Privy link mounts a clean published frame",
    async (id) => {
        const before = nodeEnv.TEMPO_MAINNET;
        nodeEnv.TEMPO_MAINNET = true;
        const container = document.createElement("div");
        const root = createRoot(container);
        const show = (query: object) => {
            mockQuery = query;
            act(() =>
                root.render(
                    <GameRoute
                        game={{ ...game, id }}
                        frame={frame}
                        killSwitch={{ paused: false, releases: [] }}
                        canonical={"/games/" + id}
                    />
                )
            );
            return container.querySelector("[data-game]");
        };
        try {
            expect(show({}).getAttribute("data-mode")).toBe("auto");
            const draft = show({ live: "" });
            expect(draft.getAttribute("data-mode")).toBe("live");
            const clean = show({ live: "", privyTest: "1" });
            expect(clean).not.toBe(draft);
            expect(clean.getAttribute("data-mode")).toBe("published");
            expect(show({ privyTest: "1" })).toBe(clean);
        } finally {
            act(() => root.unmount());
            nodeEnv.TEMPO_MAINNET = before;
            mockQuery = {};
        }
    }
);

async function render(props: object) {
    const container = document.createElement("div");
    document.body.append(container);
    await act(async () =>
        createRoot(container).render(<GameRoute {...(props as any)} />)
    );
    return container;
}

test.each([
    ["1", true, "published"],
    ["0", true, "auto"],
    [undefined, true, "auto"],
    ["1", false, "auto"],
] as const)(
    "branch preview uses the published park only with privyTest=%s and a checkout host (%s)",
    async (privyTest, enabled, mode) => {
        const before = [
            nodeEnv.TEMPO_MAINNET,
            nodeEnv.GAME_CHECKOUT_HOST,
        ] as const;
        nodeEnv.TEMPO_MAINNET = false;
        nodeEnv.GAME_CHECKOUT_HOST = enabled
            ? "https://oncyber-git-dev-commerce-oncyber.vercel.app"
            : "";
        mockQuery = { privyTest };
        try {
            const page = await render({
                game: { ...game, id: "luna-luna-1987" },
                frame,
                killSwitch: { paused: false, releases: [] },
                canonical: "/games/luna-luna-1987",
            });
            expect(
                page.querySelector("[data-game]").getAttribute("data-mode")
            ).toBe(mode);
        } finally {
            [nodeEnv.TEMPO_MAINNET, nodeEnv.GAME_CHECKOUT_HOST] = before;
            mockQuery = {};
        }
    }
);

test("the page names its canonical address, whichever address served it", async () => {
    const page = await render({
        game,
        frame,
        killSwitch: { paused: false, releases: [] },
        canonical: "https://oncyber.io/sky-run",
    });
    const canonical = page.querySelectorAll('link[rel="canonical"]');
    expect(canonical).toHaveLength(1);
    expect(canonical[0].getAttribute("href")).toBe(
        "https://oncyber.io/sky-run"
    );
    expect(page.querySelector("title").textContent).toBe("Sky Run · Oncyber");
    // Hidden at launch: not for search engines yet.
    expect(
        page.querySelector('meta[name="robots"]').getAttribute("content")
    ).toBe("noindex,nofollow");
    expect(page.querySelector("[data-game]").getAttribute("data-frame")).toBe(
        frame.src
    );
});

test("the same gates stand in front of the game at either address", async () => {
    const page = await render({
        game,
        frame,
        killSwitch: { paused: true, releases: [] },
        canonical: "https://oncyber.io/sky-run",
    });
    expect(page.textContent).toContain("paused");
    expect(page.querySelector("[data-game]")).toBeNull();
});

test("a test site passes only the house game's own opt-in to a clean frame", async () => {
    const previous = process.env.NEXT_PUBLIC_VERCEL_ENV;
    const release = "0123456789abcdef";
    const show = async (id: string, frame: object, house = true) => {
        const page = await render({
            game: { ...game, id, registered: true, house },
            frame,
            killSwitch: { paused: false, releases: [] },
            canonical: "/games/" + id,
        });
        return page.querySelector("[data-game]").getAttribute("data-frame");
    };
    const src = `/api/games/releases/hotfoot/${release}/index.html`;
    const hosted = { src, release, source: "hosted" };
    const origin = "#oncyber-page=https%3A%2F%2Fpreview.example";
    const dev = { source: "dev", src: "http://127.0.0.1:14750/" + origin };
    try {
        mockQuery = {
            prediction: "1",
            predictServe: "1",
            parallelRaces: "1",
            party: "private",
        };
        process.env.NEXT_PUBLIC_VERCEL_ENV = "production";
        expect(await show("hotfoot", hosted)).toBe(src);
        process.env.NEXT_PUBLIC_VERCEL_ENV = "preview";
        expect(await show("hotfoot", hosted)).toBe(src + "?prediction=1");
        expect(await show("ace", dev)).toBe(
            "http://127.0.0.1:14750/?predictServe=1" + origin
        );
        expect(await show("luna-luna-1987", dev)).toBe(
            "http://127.0.0.1:14750/?parallelRaces=1" + origin
        );
        expect(await show("garden", dev)).toBe(dev.src);
        expect(await show("hotfoot", hosted, false)).toBe(src);
        for (const change of [
            { preview: 1 },
            { source: "branch" },
            { hostFeatures: ["commerce"] },
            { src: src + "?signature=abc" },
            { src: "https://external.example" + src },
        ]) {
            const frame = { ...hosted, ...change };
            expect(await show("hotfoot", frame)).toBe(frame.src);
        }
        mockQuery = { prediction: ["1", "0"] };
        expect(await show("hotfoot", hosted)).toBe(src);
        expect(await show("ace", dev)).toBe(dev.src);
    } finally {
        mockQuery = {};
        if (previous === undefined) delete process.env.NEXT_PUBLIC_VERCEL_ENV;
        else process.env.NEXT_PUBLIC_VERCEL_ENV = previous;
    }
});
