/** @jest-environment jsdom */
import "@features/content-host/menuVisitor.testSetup";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
    failLobbyDestination,
    requestLobbyDestinationBack,
} from "@utils/lobbyDestinationBridge";
import ControllerHost from "@features/controller/ControllerHost";
import { pressStart } from "@features/controller/pagePad";
import { menuPlace } from "@features/oncyber-menu/menuPlace";
import GameDeviceGate from "./GameDeviceGate";

jest.mock("@utils/lobbyDestinationBridge", () => ({
    failLobbyDestination: jest.fn(),
    requestLobbyDestinationBack: jest.fn(() => false),
    isLobbyDestination: () => false,
}));
jest.mock("@features/landing-carousel/components/Header", () => () => null);
jest.mock("@features/oncyber-menu/StartPlaces", () => () => null);
jest.mock("@features/party/partyLine", () => ({ usePartyLine: () => null }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;

const PHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148";

async function mount(devices: string[], agent?: string) {
    if (agent)
        Object.defineProperty(navigator, "userAgent", {
            value: agent,
            configurable: true,
        });
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
        root.render(
            <>
                <ControllerHost />
                <GameDeviceGate
                    game={{
                        id: "padel",
                        title: "Padel",
                        devices: devices as any,
                    }}
                >
                    <iframe src="/game-builds/padel/index.html" />
                </GameDeviceGate>
            </>
        );
    });
    return container;
}

describe("GameDeviceGate", () => {
    const agent = navigator.userAgent;
    afterEach(() => {
        Object.defineProperty(navigator, "userAgent", {
            value: agent,
            configurable: true,
        });
        act(() => root.unmount());
        document.body.innerHTML = "";
        jest.clearAllMocks();
    });

    it("mounts a game on a device it supports", async () => {
        const page = await mount(["desktop", "gamepad"]);
        expect(page.querySelector("iframe")).not.toBeNull();
        expect(failLobbyDestination).not.toHaveBeenCalled();
        expect(page.querySelector("[data-dock-action=menu]")).toBeNull();
        expect(menuPlace()).toBeNull();
    });

    it("never mounts a game on a phone it doesn't claim", async () => {
        const page = await mount(["desktop", "gamepad"], PHONE);
        expect(page.querySelector("iframe")).toBeNull();
        expect(page.textContent).toContain("Padel isn’t on phones yet.");
        expect(page.textContent).toContain("on a computer");
        expect(page.querySelector("a")?.getAttribute("href")).toBe("/?lobby=1");
        expect(failLobbyDestination).toHaveBeenCalledWith(
            "Padel isn’t on phones yet.",
            "padel-device",
            false
        );
    });

    it("supports touch, O and Start without mounting the game or losing the way back", async () => {
        const page = await mount(["desktop"], PHONE);
        const trigger = page.querySelector<HTMLButtonElement>(
            "[data-dock-action=menu]"
        );
        const menu = () => page.querySelector("[data-oncyber-menu]");
        expect(trigger.getAttribute("aria-keyshortcuts")).toBe("O");
        act(() => trigger.click());
        expect(menu().querySelector(".status").textContent).toContain("Padel");
        act(() =>
            menu()
                .querySelector<HTMLButtonElement>("[data-menu-row=resume]")
                .click()
        );
        expect(menu()).toBeNull();
        act(() => {
            window.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "o",
                    code: "KeyO",
                    cancelable: true,
                })
            );
        });
        expect(menu()).not.toBeNull();
        act(() => pressStart(document, 1000));
        expect(menu()).toBeNull();
        act(() => pressStart(document, 1500));
        const leave = menu().querySelector<HTMLButtonElement>(
            "[data-menu-row=leave]"
        );
        expect(leave.textContent).toContain("Back to lobby");
        jest.mocked(requestLobbyDestinationBack).mockReturnValueOnce(true);
        act(() => leave.click());
        expect(requestLobbyDestinationBack).toHaveBeenCalledTimes(1);
        expect(menu()).toBeNull();
        expect(page.querySelector("iframe")).toBeNull();
        expect(page.querySelector('a[href="/?lobby=1"]')).not.toBeNull();
    });

    it("mounts a game on a phone it claims", async () => {
        const page = await mount(["desktop", "phone"], PHONE);
        expect(page.querySelector("iframe")).not.toBeNull();
    });
});
