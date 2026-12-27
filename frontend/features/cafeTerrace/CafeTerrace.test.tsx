/** @jest-environment jsdom */
import "@features/content-host/menuVisitor.testSetup";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ControllerHost from "@features/controller/ControllerHost";
import { menuPlace } from "@features/oncyber-menu/menuPlace";
import CafeTerrace, { CAFE_TERRACE_TITLE } from "./CafeTerrace";
import { createWorld } from "./world/world";

jest.mock("@features/landing-carousel/components/Header", () => () => null);
jest.mock("@features/oncyber-menu/StartPlaces", () => () => null);
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => null,
    returnWithParty: jest.fn(),
}));
jest.mock("@utils/lobbyDestinationBridge", () => ({
    failLobbyDestination: jest.fn(),
    isLobbyDestination: () => false,
    requestLobbyDestinationBack: () => false,
    registerLobbyDestinationEntry: () => () => {},
    waitForLobbyDestinationEntry: () => new Promise(() => {}),
}));
const mockPush = jest.fn();
jest.mock("next/router", () => ({
    __esModule: true,
    default: jest.requireActual("next/router").default,
    useRouter: () => ({ push: mockPush }),
}));
jest.mock("@features/lobby/avatarSelection", () => ({}));
jest.mock("@features/worlds/WorldStars", () => ({ WorldStars: () => null }));
jest.mock("./room", () => ({ WorldRoom: jest.fn() }));
jest.mock("./world/world", () => ({ createWorld: jest.fn() }));
jest.mock("./world/terrace", () => ({ PAINTING_ASPECT: 1 }));
jest.mock("./useTownsfolk", () => ({
    useTownsfolk: () => ({ contacts: [], messages: [] }),
}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test("a failed Café renderer keeps Start and the direct lobby link, with no gameplay tools", async () => {
    const element = document.createElement("div");
    document.body.append(element);
    const root = createRoot(element);
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    const reason = new Error("No WebGL");
    (createWorld as jest.Mock).mockImplementation(() => ({
        ready: Promise.reject(reason),
        dispose: jest.fn(),
    }));
    try {
        await act(async () => {
            root.render(
                <>
                    <ControllerHost />
                    <CafeTerrace />
                </>
            );
        });
        expect(log).toHaveBeenCalledWith("[cafe-terrace]", reason);
        expect(
            element.querySelector("[role=alert] a")?.getAttribute("href")
        ).toBe("/?lobby=1");
        expect(menuPlace()).toMatchObject({
            title: CAFE_TERRACE_TITLE,
            id: "cafe-terrace",
            kind: "hangout",
            tools: [],
            sound: false,
        });
        act(() =>
            element
                .querySelector<HTMLButtonElement>("[data-dock-action=menu]")
                .click()
        );
        act(() =>
            document
                .querySelector<HTMLButtonElement>("[data-menu-row=leave]")
                .click()
        );
        expect(mockPush).toHaveBeenCalledWith("/?lobby=1");
    } finally {
        log.mockRestore();
        act(() => root.unmount());
        element.remove();
    }
});
