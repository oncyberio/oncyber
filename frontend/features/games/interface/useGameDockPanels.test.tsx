/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useGameDockPanels } from "./useGameDockPanels";
import { gamePauseHeld } from "../contract/gamePause";

jest.mock("next/router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@features/lobby/LobbyExplorePanel", () => ({
    __esModule: true,
    default: ({ active }: { active: boolean }) => (
        <div data-testid="search" data-active={active || undefined} />
    ),
}));
jest.mock("@utils/lobbyDestinationBridge", () => ({
    requestLobbyPartyTravel: jest.fn(() => false),
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let dock: ReturnType<typeof useGameDockPanels>;
const setShown = jest.fn();

function Harness({ withChat = true }: { withChat?: boolean }) {
    dock = useGameDockPanels({
        chat: withChat ? { shown: true, setShown } : undefined,
    });
    return dock.node;
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
});

test("the dock gains Search worlds and More, as in a space", () => {
    act(() => root.render(<Harness />));
    expect(dock.actions.map((action) => action.id)).toEqual(["search", "more"]);
    expect(dock.panel).toBeNull();
    act(() => dock.actions[0].onClick());
    expect(dock.panel).toBe("search");
    expect(
        container.querySelector('[data-testid="search"][data-active]')
    ).not.toBeNull();
    expect(gamePauseHeld()).toBe(false);
    act(() => dock.actions[1].onClick());
    expect(dock.panel).toBe("more");
    expect(gamePauseHeld()).toBe(false);
    expect(dock.actions[1].label).toBe("Close More");
    expect(container.textContent).toContain("Copy link");
    const hide = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Hide chat"]'
    );
    act(() => hide.click());
    expect(setShown).toHaveBeenCalledWith(false);
    expect(dock.panel).toBeNull();
    expect(gamePauseHeld()).toBe(false);
});

test("More has no chat row where the game has no chat", () => {
    act(() => root.render(<Harness withChat={false} />));
    act(() => dock.actions[1].onClick());
    expect(container.textContent).not.toContain("Hide chat");
});

test("the game's group leaves page rows intact and sends the choice after closing", () => {
    const select = jest.fn(() => expect(gamePauseHeld()).toBe(false));
    const closed = jest.fn();
    const credits = jest.fn();
    function Game() {
        dock = useGameDockPanels({
            onClosed: closed,
            onCredits: credits,
            menu: { items: [{ id: "map", label: "Park map" }], select },
        });
        return dock.node;
    }
    act(() => root.render(<Game />));
    expect(container.textContent).toBe("");
    act(() => dock.actions[1].onClick());
    const map = container.querySelector<HTMLButtonElement>(
        '[role="group"] button'
    );
    const page = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Credits"]'
    );
    expect(map.textContent).toBe("Park map");
    expect(page).not.toBeNull();
    expect(document.activeElement.getAttribute("aria-label")).toBe("Copy link");
    act(() => {
        document.activeElement.dispatchEvent(
            new KeyboardEvent("keydown", { key: "End", bubbles: true })
        );
    });
    expect(document.activeElement).toBe(map);
    act(() => map.click());
    expect(select).toHaveBeenCalledWith("map");
    expect(select).toHaveBeenCalledTimes(1);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(dock.panel).toBeNull();

    act(() => dock.actions[1].onClick());
    act(() =>
        container
            .querySelector<HTMLButtonElement>('button[aria-label="Credits"]')
            .click()
    );
    expect(dock.panel).toBeNull();
    expect(credits).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledTimes(1);
});

test("Users list follows the room while More stays open and the world keeps running", () => {
    const self = { id: "me", name: "Rayan", avatar: "" };
    const peer = {
        id: "friend",
        name: "Ada",
        avatar: "https://example.org/a.png",
    };
    function Room({ alone = false }) {
        dock = useGameDockPanels({
            users: {
                self,
                status: "connected",
                contacts: alone ? [] : [peer],
                talking: alone ? [] : [peer.id],
            },
        });
        return dock.node;
    }
    act(() => root.render(<Room />));
    act(() => dock.actions[1].onClick());
    const users = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Users list"]'
    );
    expect(users.getAttribute("aria-expanded")).toBe("false");
    act(() => users.click());
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(
        container.querySelector('[aria-label="Speaking"]').closest("li")
            .textContent
    ).toContain("Ada");
    expect(gamePauseHeld()).toBe(false);
    act(() => root.render(<Room alone />));
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container.querySelector("li").textContent).toContain("Rayan");
    expect(container.querySelector('[aria-label="Speaking"]')).toBeNull();
    act(() => users.click());
    expect(container.querySelector("ul")).toBeNull();
    expect(dock.panel).toBe("more");
});
