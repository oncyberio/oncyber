/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import LobbyOnScreenPeople from "./LobbyOnScreenPeople";
import type { LobbyStage } from "./LobbyConnection";

jest.mock("./PersonPortrait", () => ({
    __esModule: true,
    default: () => null,
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const stage = (patch: Partial<LobbyStage> = {}): LobbyStage => ({
    speakers: [],
    limit: 5,
    role: "owner",
    muted: false,
    requested: false,
    requests: [
        { sessionId: "7", name: "Ada", avatar: "https://example.test/a.png" },
        { sessionId: "9", name: "Lin", avatar: "" },
    ],
    mutedPeople: [],
    spatial: true,
    ...patch,
});
const players = [
    { id: "7", name: "Ada", avatar: "", isLocal: false },
    { id: "9", name: "Lin", avatar: "", isLocal: false },
    { id: "3", name: "Mo", avatar: "", isLocal: false, role: "admin" as const },
    { id: "1", name: "Rae", avatar: "", isLocal: true, role: "owner" as const },
];
const show = (props: Partial<Parameters<typeof LobbyOnScreenPeople>[0]>) =>
    act(() =>
        root.render(
            <LobbyOnScreenPeople
                on
                players={players}
                stage={stage()}
                onAdmin={jest.fn().mockResolvedValue("")}
                onOpen={jest.fn()}
                onTakeOff={jest.fn()}
                {...props}
            />
        )
    );
const press = (label: string) =>
    act(async () =>
        container
            .querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
            .click()
    );
const labels = () =>
    Array.from(container.querySelectorAll("button")).map(
        (button) => button.getAttribute("aria-label") || button.textContent
    );

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

it("an admin answers who asks to speak, also with the list off", async () => {
    const onAdmin = jest.fn().mockResolvedValue("");
    show({ on: false, onAdmin });
    expect(container.textContent).toBe("Adaasks to speakLinasks to speak");
    await press("Yes, let Ada");
    expect(onAdmin).toHaveBeenCalledWith("stage-add", "7");
    await press("Not now");
    expect(onAdmin).toHaveBeenLastCalledWith("decline-request", "7");
});

it("says when voice is full, and why the lobby refused", async () => {
    const onAdmin = jest.fn().mockResolvedValue("You’re not an admin here.");
    const speakers = Array.from({ length: 5 }, (_, i) => ({
        sessionId: `s${i}`,
        name: `S${i}`,
        avatar: "",
    }));
    show({ onAdmin, stage: stage({ speakers }) });
    await press("Yes, let Ada");
    expect(onAdmin).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Voice is full: 5 of 5.");
    show({ onAdmin });
    await press("Yes, let Ada");
    expect(container.textContent).toContain("You’re not an admin here.");
});

it("mutes who can speak, and removes after asking once more", async () => {
    const onAdmin = jest.fn().mockResolvedValue("");
    show({
        onAdmin,
        stage: stage({
            requests: [],
            speakers: [{ sessionId: "7", name: "Ada", avatar: "" }],
        }),
    });
    // You first. Nobody mutes or removes someone who looks after the lobby.
    expect(
        Array.from(
            container.querySelectorAll(".people-name"),
            (name) => name.textContent
        )
    ).toEqual(["You", "Ada", "Lin", "Mo"]);
    expect(labels()).toEqual([
        "People 4",
        "Mute Ada",
        "Remove Ada",
        "Remove Lin",
        "Hide people",
    ]);
    await press("Mute Ada");
    expect(onAdmin).toHaveBeenCalledWith("mute", "7");
    await press("Remove Lin");
    expect(onAdmin).toHaveBeenCalledTimes(1);
    await press("Remove Lin");
    expect(onAdmin).toHaveBeenLastCalledWith("kick", "9");
});

it("gives a visitor who isn't an admin the names and nothing else", () => {
    show({ stage: stage({ role: null }) });
    expect(labels()).toEqual(["People 4", "Hide people"]);
    show({ on: false, stage: stage({ role: null }) });
    expect(container.innerHTML).toBe("");
});
