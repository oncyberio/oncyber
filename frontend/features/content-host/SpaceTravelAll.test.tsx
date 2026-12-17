/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { goToExperience } from "@utils/experienceNavigation";
import SpaceTravelAll from "./SpaceTravelAll";
import SpacePeoplePanel from "./SpacePeoplePanel";

jest.mock("next/router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@utils/experienceNavigation", () => ({
    goToExperience: jest.fn(),
}));
jest.mock("@components/_3DExhibit-v2/context/MultiplayerProvider", () => ({
    KICK_COMMAND: "KICK_COMMAND",
    SUMMON_COMMAND: "SUMMON_COMMAND",
    useMultiplayer: jest.fn(),
}));
jest.mock("@components/_3DExhibit-v2/context/hooks/useChat", () => ({
    CHAT_TYPES: { ALERT: { label: "alert" } },
}));
jest.mock("@components/_3DExhibit-v2/hooks/useWorld", () => ({
    useWorld: () => ({ current: null }),
}));
jest.mock(
    "@components/_3DExhibit-v2/three/factory/multiplayer/constants",
    () => ({ DEFAULT_SUMMON_RADIUS: 5, TELEPORT_TO_USER: "TELEPORT_TO_USER" })
);

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const handlers = new Map<string, (data: unknown, from: string) => void>();
const service = {
    onCommand: jest.fn((type: string, handler: any) =>
        handlers.set(type, handler)
    ),
    offCommand: jest.fn(),
    sendCommand: jest.fn(),
};
const mod = {
    sessionId: "mod",
    userId: "0xmod",
    userData: { username: "Rayan", isAdmin: true },
};
const visitor = {
    sessionId: "ada",
    userId: "0xada",
    userData: { username: "Ada" },
};
const social = (self: string, isMod: boolean) => ({
    MultiplayerService: { current: service },
    room: { id: "room", sessionId: self, isMod, numOfUsers: 2 },
    chat: { admins: [mod], users: [visitor], pushMessage: jest.fn() },
});
const destination = { href: "/gallery", title: "The Gallery" };

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    handlers.clear();
    jest.useRealTimers();
    jest.clearAllMocks();
});

test("a visitor follows a moderator's take-everyone, and nobody else's", () => {
    (useMultiplayer as jest.Mock).mockReturnValue(social("ada", false));
    act(() => root.render(<SpaceTravelAll />));
    const receive = handlers.get("TRAVEL_ALL_COMMAND");
    act(() => receive({ destination }, "ada"));
    act(() => receive({ destination }, "stranger"));
    act(() => receive({ destination: { href: "https://x.test" } }, "mod"));
    expect(container.textContent).toBe("");
    act(() => receive({ destination }, "mod"));
    expect(container.textContent).toContain(
        "Rayan is taking everyone to The Gallery."
    );
    act(() => jest.advanceTimersByTime(5200));
    expect(goToExperience).toHaveBeenCalledTimes(1);
    expect(goToExperience).toHaveBeenCalledWith(
        "/gallery",
        expect.any(Function)
    );
    act(() => root.unmount());
    expect(service.offCommand).toHaveBeenCalledWith(
        "TRAVEL_ALL_COMMAND",
        receive
    );
    root = createRoot(container);
});

test("a space's moderator removes a visitor and takes everyone from the people menu", () => {
    (useMultiplayer as jest.Mock).mockReturnValue(social("mod", true));
    const travel = jest.fn();
    act(() =>
        root.render(
            <SpacePeoplePanel
                status="connected"
                onClose={jest.fn()}
                onTravelAll={travel}
            />
        )
    );
    const press = (label: string) =>
        act(() =>
            container
                .querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)
                .click()
        );
    const item = (text: string) =>
        [
            ...container.querySelectorAll<HTMLButtonElement>(
                '[role="menuitem"]'
            ),
        ].find((button) => button.textContent === text);
    press("Manage Ada");
    act(() => item("Remove from space").click());
    expect(service.sendCommand).toHaveBeenCalledWith("KICK_COMMAND", {
        userId: "0xada",
    });
    press("Manage Rayan");
    expect(item("Bring everyone here")).toBeDefined();
    act(() => item("Take everyone to another world").click());
    expect(travel).toHaveBeenCalledTimes(1);
});

test("a visitor's people menu has no moderator tools", () => {
    (useMultiplayer as jest.Mock).mockReturnValue(social("ada", false));
    act(() =>
        root.render(
            <SpacePeoplePanel
                status="connected"
                onClose={jest.fn()}
                onTravelAll={jest.fn()}
            />
        )
    );
    expect(container.querySelector('[aria-label="Manage Ada"]')).toBeNull();
    act(() =>
        container
            .querySelector<HTMLButtonElement>('[aria-label="Manage Rayan"]')
            .click()
    );
    expect(
        [...container.querySelectorAll('[role="menuitem"]')].map(
            (button) => button.textContent
        )
    ).toEqual(["Go to them"]);
});
