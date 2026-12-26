/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import HomeChat, { type HomeChatState } from "./HomeChat";
import { PartyInvitations } from "./PartyInvitations";
import { partyLine, partyOf, person } from "./party.fixture";
import useController from "./useController";

type Social = ComponentProps<typeof HomeChat>["social"];

const view = document.createElement("div");
const footer = document.createElement("footer");
const round = document.createElement("button");
round.dataset.consoleChat = "";
const dock = document.createElement("div");
footer.append(round, dock);
let root: ReturnType<typeof createRoot>;

const openSocial = jest.fn(),
    closeChat = jest.fn(),
    onReading = jest.fn(),
    retry = jest.fn(),
    sendMessage = jest.fn(() => true),
    groupAction = jest.fn(async () => ({}));
const me = { id: "me", name: "Alex", isLocal: true };
const sam = { id: "sam", name: "Sam" };
const line = {
    id: "1",
    sessionId: "sam",
    name: "Sam",
    avatar: "",
    text: "Hello all",
    sentAt: 10,
};
const party = (id: string, name: string, text?: string, sentAt = 20) => {
    const messages = text
        ? [{ ...line, id: id + sentAt, groupId: id, text, sentAt }]
        : [];
    return { id, name, ownerId: "me", members: [me, sam], messages };
};
const friday = party("friday", "Friday", "Party only");
let social: any;
let invites: ReturnType<typeof partyLine>;
let chat: HomeChatState | undefined;
let unread: Record<string, number>;

function render(patch: any = {}, next = chat) {
    social = { ...social, ...patch };
    social.groupMessages = social.groups.flatMap((group) => group.messages);
    chat = next;
    act(() =>
        root.render(
            <PartyInvitations line={invites} social={social}>
                <HomeChat
                    {...{
                        social: social as Social,
                        dock,
                        chat,
                        unread,
                        openSocial,
                        closeChat,
                        onReading,
                    }}
                />
            </PartyInvitations>
        )
    );
}
const preview = () =>
    dock.querySelector<HTMLButtonElement>("[data-last-message]");
const input = () => dock.querySelector<HTMLInputElement>("form input");
const log = () => dock.querySelector(".chat-log")?.textContent;
const open = (thread?: string) => render({}, { open: true, thread });

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.append(view, footer);
});
beforeEach(() => {
    jest.clearAllMocks();
    // jsdom lays nothing out; only controls with a box take focus.
    jest.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
        {},
    ] as any);
    root = createRoot(view);
    invites = partyLine();
    chat = undefined;
    unread = {};
    social = {
        status: "connected",
        sessionId: "me",
        groupsSupported: true,
        players: [me, sam],
        messages: [line],
        groups: [],
        retry,
        sendMessage,
        groupAction,
    };
});
afterEach(() => {
    act(() => root.unmount());
    jest.restoreAllMocks();
});
afterAll(() => {
    view.remove();
    footer.remove();
});

test("shows the newest line, and opens on it without putting a private one on screen", () => {
    render();
    expect(preview().textContent).toContain("Hello all");
    // What strangers say doesn't push the party's own line aside.
    const later = { ...line, id: "2", text: "Anyone?", sentAt: 30 };
    render({ groups: [friday], messages: [line, later] });
    expect(preview().textContent).toContain("Party only");
    const whisper = { ...line, id: "3", recipientId: "me", sentAt: 40 };
    const secret = { ...whisper, text: "Private details" };
    const others = { ...secret, id: "4", recipientId: "kim", sentAt: 50 };
    render({ messages: [line, secret, others] });
    expect(dock.querySelectorAll("[data-last-message]")).toHaveLength(1);
    expect(preview().textContent).toContain("Direct message");
    expect(preview().textContent).not.toContain("Private details");
    act(() => preview().click());
    expect(openSocial).toHaveBeenCalledWith("chat", "direct:sam");
    render({ status: "offline" });
    expect(preview()).toBeNull();
});

test("opens on what was asked for, else on what waits unread, else on a new party", () => {
    render({ groups: [friday] });
    expect(input().closest<HTMLElement>("section").dataset.open).toBe(
        undefined
    );
    open();
    expect(input().getAttribute("aria-label")).toBe("Message Friday");
    expect(document.activeElement).toBe(input());
    expect(onReading).toHaveBeenLastCalledWith("group:friday");
    expect(preview().hidden).toBe(true);
    open("global");
    expect(onReading).toHaveBeenLastCalledWith("global");
    expect(log()).toContain("Hello all");
    expect(log()).not.toContain("Party only");
    // Where it was, once nothing is new.
    render({}, { open: false });
    expect(onReading).toHaveBeenLastCalledWith(undefined);
    open();
    expect(onReading).toHaveBeenLastCalledWith("global");
    render({}, { open: false });
    unread = { "group:friday": 1 };
    open();
    expect(onReading).toHaveBeenLastCalledWith("group:friday");
    // A party joined while it is open takes the screen at once.
    const weekend = party("weekend", "Weekend");
    render({ groups: [friday, weekend] });
    expect(input().getAttribute("aria-label")).toBe("Message Weekend");
    open("direct:sam");
    expect(input().getAttribute("aria-label")).toBe("Message Sam");
});

test("sends to the conversation on show, and keeps a draft through closing", async () => {
    render({ groups: [friday] });
    open();
    const type = (text: string) =>
        act(() => {
            input().value = text;
            Simulate.change(input());
        });
    const send = () =>
        act(async () => {
            input().form.requestSubmit();
        });
    type("On my way");
    render({}, { open: false });
    open("group:friday");
    expect(input().value).toBe("On my way");
    await send();
    expect(groupAction).toHaveBeenCalledWith({
        action: "message",
        groupId: "friday",
        text: "On my way",
    });
    open("global");
    type("Hi");
    await send();
    expect(sendMessage).toHaveBeenCalledWith("Hi");
    expect(groupAction).toHaveBeenCalledTimes(1);
});

test("closes with Escape and gives focus back to where it was", () => {
    const tile = document.createElement("button");
    document.body.append(tile);
    try {
        render({ groups: [friday] });
        tile.focus();
        open();
        expect(document.activeElement).toBe(input());
        act(() => {
            input().dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
            );
        });
        expect(closeChat).toHaveBeenCalled();
        render({}, { open: false });
        expect(document.activeElement).toBe(tile);
        // A phone leaves focus on the page when a button is tapped.
        tile.blur();
        open();
        render({}, { open: false });
        expect(document.activeElement).toBe(round);
        // Someone who moved on keeps their place.
        open();
        tile.focus();
        render({}, { open: false });
        expect(document.activeElement).toBe(tile);
    } finally {
        tile.remove();
    }
});

test("a person or a party is managed in Party", () => {
    render({ groups: [friday] });
    open();
    act(() =>
        dock
            .querySelector<HTMLButtonElement>(
                'button[aria-label="Manage Friday"]'
            )
            .click()
    );
    expect(openSocial).toHaveBeenLastCalledWith("party");
});

test("says why nothing can be sent while offline, and tries again", () => {
    render({ groups: [friday] });
    open();
    expect(dock.querySelector('[role="alert"]')).toBeNull();
    for (const status of ["offline", "connecting"]) {
        render({ status, retrying: true });
        expect(dock.querySelector('[role="alert"]')).toBeNull();
        expect(dock.querySelector(".notice-primary")).toBeNull();
    }
    render({ status: "offline", retrying: false });
    expect(dock.querySelector('[role="alert"]').textContent).toBe(
        "You’re offline."
    );
    act(() => dock.querySelector<HTMLButtonElement>(".notice-primary").click());
    expect(retry).toHaveBeenCalledTimes(1);
    // Their own removal is not a matter of trying again.
    render({ stopped: "removed" });
    expect(dock.querySelector(".notice-primary")).toBeNull();
});

test("a controller sends, scrolls and leaves from inside the chat", async () => {
    jest.useFakeTimers();
    jest.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(40);
    const pads = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
    const pad = { index: 0, id: "", mapping: "standard", buttons, axes: [] };
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [pad],
    });
    const home = jest.fn();
    const page = { current: document.body };
    function Pad() {
        useController(page, {
            booting: false,
            editing: false,
            party: jest.fn(),
            browsing: true,
            launch: home,
            search: home,
            move: home,
            cycle: home,
            chat: home,
            back: home,
            details: home,
            sound: jest.fn(),
        });
        return null;
    }
    const press = async (index: number) => {
        for (const pressed of [true, false]) {
            buttons[index].pressed = pressed;
            await act(async () => {
                jest.advanceTimersByTime(64);
            });
        }
    };
    const hand = document.createElement("div");
    const loop = createRoot(hand);
    try {
        render({ groups: [friday] });
        open();
        act(() => loop.render(<Pad />));
        await act(async () => {
            jest.advanceTimersByTime(64);
        });
        act(() => {
            input().value = "Good game";
            Simulate.change(input());
        });
        await press(0);
        expect(groupAction).toHaveBeenCalledWith({
            action: "message",
            groupId: "friday",
            text: "Good game",
        });
        // Up and down read the conversation, without leaving the field.
        const lines = dock.querySelector<HTMLElement>('[role="log"]');
        lines.scrollBy = jest.fn();
        await press(12);
        expect(lines.scrollBy).toHaveBeenCalledWith({ top: -56 });
        expect(document.activeElement).toBe(input());
        await press(1);
        expect(closeChat).toHaveBeenCalledTimes(1);
        // Nothing of it reached Home, behind the chat.
        expect(home).not.toHaveBeenCalled();
    } finally {
        act(() => loop.unmount());
        if (pads) Object.defineProperty(navigator, "getGamepads", pads);
        else Reflect.deleteProperty(navigator, "getGamepads");
        jest.useRealTimers();
    }
});

test("Invite starts a party inside a DM, keeping the draft and recipient", async () => {
    const invite = () =>
        dock.querySelector<HTMLButtonElement>("[data-invite-person]");
    open("global");
    expect(invite()).toBeNull();
    open("direct:sam");
    expect(invite().getAttribute("aria-label")).toBe("Invite Sam");
    act(() => {
        input().value = "Hi Sam";
        Simulate.change(input());
    });
    await act(async () => {
        invite().click();
        invite().click();
    });
    expect(invites.create).toHaveBeenCalledTimes(1);
    invites = { ...invites, view: partyOf([person("me", { leader: true })]) };
    await act(async () => render({ groups: [friday] }));
    expect(invites.invite).toHaveBeenCalledWith("sam");
    expect(invite().textContent).toBe("Invited");
    expect(input().value).toBe("Hi Sam");
    expect(input().getAttribute("aria-label")).toBe("Message Sam");
});

test("only eligible online peers can be invited by DM", () => {
    open("direct:sam");
    const noInvite = () =>
        expect(dock.querySelector("[data-invite-person]")).toBeNull();
    const leader = person("me", { leader: true });
    for (const line of [
        partyLine({ supported: false }),
        partyLine({
            view: partyOf([person("me"), person("fox", { leader: true })]),
        }),
        partyLine({ view: partyOf([leader, person("sam")]) }),
        partyLine({ limit: 2, view: partyOf([leader, person("fox")]) }),
    ]) {
        invites = line;
        render();
        noInvite();
    }
    invites = partyLine();
    render({ players: [me] });
    noInvite();
});

test("alone, Party opens the sidebar without creating a group or sending a draft", async () => {
    render({
        players: [me, { id: "pad", name: "Local", isLocal: true }],
        messages: [],
    });
    open();
    act(() => {
        input().value = "Unsent";
        Simulate.change(input());
    });
    const switcher = dock.querySelector<HTMLButtonElement>(".chat-switcher");
    expect(switcher.disabled).toBe(false);
    act(() => switcher.click());
    const room = dock.querySelector<HTMLButtonElement>(".chat-contact");
    const entry = dock.querySelector<HTMLButtonElement>(".chat-party-entry");
    expect(entry.textContent).toBe("Party");
    act(() => {
        room.focus();
        room.dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
        );
    });
    expect(document.activeElement).toBe(entry);
    await act(async () => entry.click());
    expect(openSocial).toHaveBeenCalledWith("party");
    expect(invites.create).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
    render({}, { open: false });
    open();
    expect(input().value).toBe("Unsent");
});

test("an away DM stays in Chats and cannot start a party by itself", async () => {
    render({
        players: [me],
        messages: [{ ...line, recipientId: "me" }],
    });
    open("direct:sam");
    act(() => dock.querySelector<HTMLButtonElement>(".chat-switcher").click());
    const entry = dock.querySelector<HTMLButtonElement>(".chat-party-entry");
    expect(entry.textContent).toBe("Party");
    expect(dock.querySelector('[aria-label="Message Sam"]')).toBeTruthy();
    await act(async () => entry.click());
    expect(invites.create).not.toHaveBeenCalled();
    expect(openSocial).toHaveBeenCalledWith("party");
});

test("an existing party is managed without creating another", async () => {
    render({ groups: [friday], players: [me] });
    open();
    act(() => dock.querySelector<HTMLButtonElement>(".chat-switcher").click());
    const entry = dock.querySelector<HTMLButtonElement>(".chat-party-entry");
    expect(entry.textContent).toBe("Manage party");
    await act(async () => entry.click());
    expect(invites.create).not.toHaveBeenCalled();
    expect(openSocial).toHaveBeenCalledWith("party");
});

test("the menu starts a party from an explicit press and opens the sidebar", async () => {
    open();
    const switcher = dock.querySelector<HTMLButtonElement>(".chat-switcher");
    act(() => switcher.click());
    const create = dock.querySelector<HTMLButtonElement>(".chat-party-entry");
    expect(create.textContent).toContain("Create party");
    expect(invites.create).not.toHaveBeenCalled();
    await act(async () => create.click());
    expect(invites.create).toHaveBeenCalledTimes(1);
    expect(openSocial).toHaveBeenCalledWith("party");
    invites = { ...invites, view: partyOf([person("me", { leader: true })]) };
    await act(async () => render({ groups: [friday] }));
});
test("Home clears a preview after five seconds and keeps the message", () => {
    jest.useFakeTimers();
    try {
        render();
        expect(preview().hidden).toBe(false);
        act(() => jest.advanceTimersByTime(5000));
        expect(preview().hidden).toBe(true);
        open();
        expect(log()).toContain("Hello all");
    } finally {
        jest.useRealTimers();
    }
});
