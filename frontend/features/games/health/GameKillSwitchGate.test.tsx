/** @jest-environment jsdom */
import "@features/content-host/menuVisitor.testSetup";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
    failLobbyDestination,
    requestLobbyDestinationBack,
} from "@utils/lobbyDestinationBridge";
import { hostOncyberMenu } from "@features/controller/controllerStore";
import { menuPlace } from "@features/oncyber-menu/menuPlace";
import GameKillSwitchGate from "./GameKillSwitchGate";

jest.mock("@utils/lobbyDestinationBridge", () => ({
    failLobbyDestination: jest.fn(),
    requestLobbyDestinationBack: jest.fn(() => false),
}));
jest.mock("@features/landing-carousel/components/Header", () => () => null);
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const originalFetch = global.fetch;
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
let stopHost: () => void;

async function mount(
    pause: any,
    release?: string | Promise<string>,
    game = "ace"
) {
    (globalThis as any).fetch = jest.fn(async () => ({
        ok: release !== undefined,
        json: async () => ({ release: await release }),
    }));
    await act(async () => {
        root.render(
            <GameKillSwitchGate
                game={game}
                title={game === "ace" ? "ACE! Tennis" : "Padel"}
                killSwitch={pause}
            >
                <iframe src={`/game-builds/${game}/index.html`} />
            </GameKillSwitchGate>
        );
    });
    await act(async () => {});
    return container;
}

describe("GameKillSwitchGate", () => {
    beforeEach(() => {
        stopHost = hostOncyberMenu();
        container = document.body.appendChild(document.createElement("div"));
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => {
            root.unmount();
            stopHost();
        });
        global.fetch = originalFetch;
        document.body.innerHTML = "";
        jest.clearAllMocks();
    });

    it("mounts the game when nothing is paused, without reading the release", async () => {
        const page = await mount({ paused: false, releases: [] });
        expect(page.querySelector("iframe")).not.toBeNull();
        expect(fetch).not.toHaveBeenCalled();
        expect(menuPlace()).toBeNull();
        expect(page.querySelector("[data-dock-action=menu]")).toBeNull();
    });

    it("never mounts a disabled game, and offers the lobby", async () => {
        const page = await mount({ paused: true, releases: [] });
        expect(page.querySelector("iframe")).toBeNull();
        expect(page.textContent).toContain("This game is paused");
        expect(fetch).not.toHaveBeenCalled();
        expect(page.querySelector("[data-dock-action=menu]")).not.toBeNull();
        expect(menuPlace()).toMatchObject({
            id: "ace",
            title: "ACE! Tennis",
            kind: "game",
            keyboard: true,
            leaveLabel: "Back to lobby",
        });
        jest.mocked(requestLobbyDestinationBack).mockReturnValueOnce(true);
        act(() => menuPlace().leave());
        expect(requestLobbyDestinationBack).toHaveBeenCalledTimes(1);
        expect(page.querySelector("a")?.getAttribute("href")).toBe("/?lobby=1");
        expect(failLobbyDestination).toHaveBeenCalledWith(
            "ACE! Tennis is paused for now.",
            "ace-paused",
            false
        );
    });

    it("registers no fallback while checking a release or playing an allowed build", async () => {
        let resolve: (release: string) => void;
        const pending = new Promise<string>((done) => {
            resolve = done;
        });
        const page = await mount(
            { paused: false, releases: ["0800022feca2d8ba"] },
            pending
        );
        expect(page.querySelector("iframe")).toBeNull();
        expect(menuPlace()).toBeNull();
        expect(page.querySelector("[data-dock-action=menu]")).toBeNull();
        await act(async () => resolve("1111111111111111"));
        expect(page.querySelector("iframe")).not.toBeNull();
        expect(menuPlace()).toBeNull();
        expect(page.querySelector("[data-dock-action=menu]")).toBeNull();
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("checks a new game on the same route before mounting it and ignores late decisions", async () => {
        const page = await mount(null);
        expect(page.querySelector("iframe")).not.toBeNull();
        let resolve: (release: string) => void;
        const pending = new Promise<string>((done) => {
            resolve = done;
        });
        const policy = { paused: false, releases: ["0800022feca2d8ba"] };
        await mount(policy, pending, "padel");
        expect(page.querySelector("iframe")).toBeNull();
        expect(menuPlace()).toBeNull();
        await mount({ paused: true, releases: [] }, undefined, "padel");
        expect(menuPlace()?.id).toBe("padel");
        expect(page.querySelector("iframe")).toBeNull();
        await act(async () => resolve("1111111111111111"));
        expect(page.querySelector("iframe")).toBeNull();
        expect(menuPlace()?.id).toBe("padel");
        await mount(null);
        expect(page.querySelector("iframe")?.getAttribute("src")).toBe(
            "/game-builds/ace/index.html"
        );
        expect(menuPlace()).toBeNull();
    });

    it("pauses a disabled release and plays any other", async () => {
        const pause = { paused: false, releases: ["0800022feca2d8ba"] };
        const paused = await mount(pause, "0800022feca2d8ba");
        expect(paused.querySelector("iframe")).toBeNull();
        expect(paused.querySelector("[data-game-paused=ace]")).not.toBeNull();
        // The paused state is one of the page's overlays.
        expect(
            paused.querySelector('[data-game-overlay="paused"]')
        ).not.toBeNull();
        act(() => root.render(null));
        const fixed = await mount(pause, "1111111111111111");
        expect(fixed.querySelector("iframe")).not.toBeNull();
        expect(fixed.querySelector("[data-dock-action=menu]")).toBeNull();
        expect(menuPlace()).toBeNull();
    });
});
