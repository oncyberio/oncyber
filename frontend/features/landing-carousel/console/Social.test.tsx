/** @jest-environment jsdom */
import { act, ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { LocalPlayersProvider } from "@features/local-players/LocalPlayers";
import Social from "./Social";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isSignedIn: false }),
}));
jest.mock(
    "next/dynamic",
    () => () => require("@features/local-players/PlayerSetup").default
);

const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const close = jest.fn(),
    retry = jest.fn();
const sendMessage = jest.fn(),
    groupAction = jest.fn(),
    writeText = jest.fn();
const me = { id: "me", name: "Alex", isLocal: true };
const peer = { id: "other", name: "Alex" };
const party = {
    id: "friends",
    name: "Friday",
    ownerId: me.id,
    joinCode: "abc123",
    members: [me],
    messages: [
        {
            id: "1",
            name: "Pat",
            text: "Party only",
            sessionId: "pat",
            groupId: "friends",
            sentAt: 1,
        },
    ],
};
const connected = {
    status: "connected",
    sessionId: me.id,
    groupsSupported: true,
    groups: [party],
    messages: [
        { id: "g", name: "Chris", text: "Public" },
        { id: "d", name: "Pat", recipientId: me.id, text: "Secret DM" },
    ],
    players: [me, peer],
    invitations: [],
    retry,
    sendMessage,
    groupAction,
};
const openSocial = jest.fn();
const onPartyMembers = jest.fn();
function render(
    mode: "chat" | "party" | undefined,
    patch = {},
    chatDock?: HTMLElement
) {
    const social = { ...connected, ...patch } as unknown as ComponentProps<
        typeof Social
    >["social"];
    act(() =>
        root.render(
            <LocalPlayersProvider enabled>
                <Social
                    {...{
                        mode,
                        social,
                        close,
                        openSocial,
                        chatDock,
                        onPartyMembers,
                    }}
                />
            </LocalPlayersProvider>
        )
    );
}
function type(value: string) {
    const input = view.querySelector("form input");
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function click(label: string) {
    const button = Array.from(view.querySelectorAll("button")).find(
        (el) =>
            (el.getAttribute("aria-label") || el.textContent.trim()) ===
                label || el.querySelector(".play-sub")?.textContent === label
    );
    await act(async () => button.click());
}
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
    Object.defineProperty(navigator, "clipboard", { value: { writeText } });
});
beforeEach(() => {
    jest.clearAllMocks();
    root = createRoot(view);
    groupAction.mockResolvedValue({ groupId: party.id });
    sendMessage.mockReturnValue(true);
});
afterEach(() => act(() => root.unmount()));
afterAll(() => view.remove());

test("shows only the selected party on stage and keeps it through DMs and closing chat", async () => {
    const first = { ...party, members: [me, peer] };
    const friend = { id: "sam", name: "Sam", vrmUrl: "/models/sam.vrm" };
    const second = {
        ...party,
        id: "weekend",
        name: "Weekend",
        members: [me, friend],
    };
    const groups = [first, second];
    render("party", { groups });
    expect(onPartyMembers).toHaveBeenLastCalledWith([peer]);
    await click("Weekend");
    expect(onPartyMembers).toHaveBeenLastCalledWith([friend]);
    await click("People");
    await click("Message Alex");
    render(undefined, {
        groups: [
            first,
            { ...second, messages: [], members: [me, { ...friend }] },
        ],
    });
    expect(onPartyMembers).toHaveBeenCalledTimes(2);
    render(undefined, { groups: [first] });
    expect(onPartyMembers).toHaveBeenLastCalledWith([peer]);
    render(undefined, { groups: [] });
    expect(onPartyMembers).toHaveBeenLastCalledWith([]);
});

test("updates the stage from confirmed membership and avatar changes, clearing it on disconnect", () => {
    const players = [me, { ...peer, vrmUrl: "/models/old.vrm" }];
    render(undefined, { players, invitations: [{ inviter: peer }] });
    expect(onPartyMembers).not.toHaveBeenCalled();
    const groups = [party, { ...party, id: "joined", members: [me, peer] }];
    render(undefined, { players, groups });
    expect(onPartyMembers).toHaveBeenLastCalledWith([players[1]]);
    const changed = { ...peer, vrmUrl: "/models/new.vrm" };
    render(undefined, {
        players,
        groups: [{ ...party, members: [me, changed] }],
    });
    expect(onPartyMembers).toHaveBeenLastCalledWith([changed]);
    render(undefined, { players, groups, status: "offline" });
    expect(onPartyMembers).toHaveBeenLastCalledWith([]);
});

test("only submits to the chosen conversation and never includes direct messages", async () => {
    render("party");
    await click("Global");
    expect(view.textContent).toContain("Public");
    expect(view.textContent).not.toMatch(/Secret DM|Party only/);
    type(" public draft ");
    await click("Friday");
    expect(view.textContent).toContain("Party only");
    expect(view.textContent).not.toMatch(/Public|Secret DM/);
    type(" Private ");
    expect(sendMessage).not.toHaveBeenCalled();
    expect(groupAction).not.toHaveBeenCalled();
    await click("Send");
    expect(groupAction).toHaveBeenCalledWith({
        action: "message",
        groupId: party.id,
        text: "Private",
    });
    expect(sendMessage).not.toHaveBeenCalled();
    await click("Global");
    await click("Send");
    expect(sendMessage).toHaveBeenCalledWith("public draft");
});

test("keeps the newest line visible after reflow unless the reader scrolled back", () => {
    const original = globalThis.ResizeObserver;
    const disconnect = jest.fn();
    let reflow: () => void;
    globalThis.ResizeObserver = class {
        constructor(private readonly notify: ResizeObserverCallback) {}
        observe(node: Element) {
            if (node.getAttribute("role") === "log")
                reflow = () => this.notify([], this);
        }
        unobserve() {}
        disconnect = disconnect;
    };
    try {
        render("party");
        const log = view.querySelector<HTMLElement>('[role="log"]');
        Object.defineProperties(log, {
            scrollHeight: { value: 450 },
            clientHeight: { value: 150 },
        });
        reflow();
        expect(log.scrollTop).toBe(450);
        log.scrollTop = 75;
        act(() => {
            log.dispatchEvent(new Event("scroll"));
        });
        reflow();
        expect(log.scrollTop).toBe(75);
        render(undefined);
        expect(disconnect).toHaveBeenCalled();
    } finally {
        globalThis.ResizeObserver = original;
    }
});

test("keeps unsent text after failure and never redirects a removed party draft to Global", async () => {
    render("party");
    await click("Friday");
    type("Do not forward");
    groupAction.mockRejectedValueOnce(new Error("Please wait."));
    await click("Send");
    expect(view.querySelector('[role="alert"]').textContent).toBe(
        "Please wait."
    );
    expect(view.querySelector("input").value).toBe("Do not forward");
    render("party", { groups: [] });
    expect(view.querySelector("form")).toBeNull();
    await click("Global");
    expect(view.querySelector("input").value).toBe("");
    expect(sendMessage).not.toHaveBeenCalled();
});

test("restores focus to the Party button after a touch dismissal", () => {
    const opener = document.createElement("button");
    opener.dataset.consoleChat = "";
    document.body.appendChild(opener);
    try {
        render("party");
        expect(view.contains(document.activeElement)).toBe(true);
        render(undefined);
        expect(document.activeElement).toBe(opener);
    } finally {
        opener.remove();
    }
});

test("offers setup on one screen alongside a new invite link, even before joining a party", async () => {
    render("party", { groups: [] });
    const actions = view.querySelector(".quick-actions");
    expect(actions.textContent).toContain("Create & copy link");
    expect(actions.querySelector("[data-local-launch]").textContent).toContain(
        "Add local player"
    );
    await click("Add local player");
    // In the shared sidebar, at the end of the page.
    expect(document.querySelector("[data-player-setup][open]")).toBeTruthy();
    expect(groupAction).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
});

test("keeps controller setup available when the lobby is offline", async () => {
    render("party", { status: "offline", groups: [] });
    expect(view.querySelector("[data-local-launch]")).toBeTruthy();
    expect(view.textContent).not.toContain("Create & copy link");
    expect(groupAction).not.toHaveBeenCalled();
});

test("creates and copies only the confirmed private invite, including after a late snapshot", async () => {
    render("party", { groups: [] });
    expect(groupAction).not.toHaveBeenCalled();
    await click("Create & copy link");
    expect(groupAction).toHaveBeenCalledWith({
        action: "create",
        name: "Alex’s party",
        memberIds: [],
    });
    render("party", {
        groups: [{ ...party, id: "another", joinCode: "wrong" }],
    });
    expect(writeText).not.toHaveBeenCalled();
    await act(async () => render("party"));
    expect(view.querySelector(".quick-actions").textContent).toContain(
        "Add local player"
    );
    expect(writeText).toHaveBeenCalledWith(
        window.location.origin + "/?lobby=1&group=abc123"
    );
    render("party");
    expect(writeText).toHaveBeenCalledTimes(1);
});

test("copies the same invite when membership arrives before the create acknowledgement", async () => {
    let confirm: () => void;
    groupAction.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                confirm = () => resolve({ groupId: party.id });
            })
    );
    render("party", { groups: [] });
    await click("Create & copy link");
    render("party");
    expect(writeText).not.toHaveBeenCalled();
    await act(async () => confirm());
    expect(writeText).toHaveBeenCalledWith(
        window.location.origin + "/?lobby=1&group=abc123"
    );
});

test("closing the panel cancels copying a pending invite", async () => {
    render("party", { groups: [] });
    await click("Create & copy link");
    render(undefined);
    render("party");
    expect(writeText).not.toHaveBeenCalled();
});

test("creates a party, invites by session ID and copies the lobby join URL", async () => {
    render("party", { groups: [] });
    await click("New party");
    type(" Friday ");
    await click("Create party");
    expect(groupAction).toHaveBeenCalledWith({
        action: "create",
        name: "Friday",
        memberIds: [],
    });
    render("party");
    expect(view.textContent).toContain("Party only");
    expect(view.querySelector("dialog").contains(document.activeElement)).toBe(
        true
    );
    expect(view.querySelector("form input").getAttribute("placeholder")).toBe(
        "Message party"
    );
    await click("People");
    await click("Invite Alex");
    expect(groupAction).toHaveBeenLastCalledWith({
        action: "invite",
        groupId: party.id,
        inviteeId: peer.id,
    });
    await click("Copy invite link");
    expect(writeText).toHaveBeenCalledWith(
        window.location.origin + "/?lobby=1&group=abc123"
    );
    await click("Leave party");
    expect(groupAction).toHaveBeenLastCalledWith({
        action: "leave",
        groupId: party.id,
    });
});

test("responds to an invitation without offering owner controls to a member", async () => {
    render("party", {
        groups: [],
        invitations: [{ id: "invite", groupName: "Friday", inviter: peer }],
    });
    await click("Join party");
    expect(groupAction).toHaveBeenCalledWith({
        action: "respond-invite",
        invitationId: "invite",
        accepted: true,
    });
    render("party", { groups: [{ ...party, ownerId: peer.id }] });
    await click("People");
    expect(view.querySelector('[aria-label="Invite Alex"]')).toBeNull();
    expect(view.querySelector('[aria-label="Message Alex"]')).toBeTruthy();
});

test("keeps direct messages between online peers, never local seats, a party or Global", async () => {
    const session = {
        ...connected,
        players: [me, peer, { id: "local-2", isLocal: true, name: "Guest 2" }],
        groups: [{ ...party, members: [me, peer] }],
        messages: [
            ...connected.messages,
            {
                id: "in",
                sessionId: peer.id,
                recipientId: me.id,
                text: "Incoming",
            },
            {
                id: "out",
                sessionId: me.id,
                recipientId: peer.id,
                text: "Outgoing",
            },
            {
                id: "other",
                sessionId: peer.id,
                recipientId: "third",
                text: "Not ours",
            },
        ],
    };
    render("party", session);
    expect(view.textContent).toContain("Party only");
    await click("People");
    expect(view.querySelector('[aria-label="Message Guest 2"]')).toBeNull();
    expect(view.querySelectorAll('[aria-label="Message Alex"]')).toHaveLength(
        1
    );
    await click("Message Alex");
    expect(view.textContent).toContain("Incoming");
    expect(view.textContent).toContain("Outgoing");
    expect(view.textContent).not.toMatch(
        /Public|Party only|Not ours|Secret DM/
    );
    type("Hello Alex");
    await click("Send");
    expect(sendMessage).toHaveBeenCalledWith("Hello Alex", peer.id);
    expect(document.activeElement).toBe(view.querySelector("form input"));
    expect(groupAction).not.toHaveBeenCalled();
    type("Private draft");
    render("party", { ...session, players: [me] });
    expect(view.textContent).toContain("Incoming");
    expect(view.querySelector("form")).toBeNull();
    await click("Global");
    expect(view.querySelector<HTMLInputElement>("form input").value).toBe("");
    expect(sendMessage).toHaveBeenCalledTimes(1);
});

test("shows connection status, offers retry and handles Escape", async () => {
    render("chat", { status: "connecting" });
    expect(view.textContent).toContain("Connecting");
    render("chat", { status: "offline" });
    await click("Retry");
    expect(retry).toHaveBeenCalled();
    act(() => {
        view.querySelector("dialog").dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
    });
    expect(close).toHaveBeenCalled();
});

test("retains a rejected global message for an explicit retry", async () => {
    sendMessage.mockReturnValueOnce(false);
    render("chat");
    type("Send once");
    await click("Send");
    expect(view.querySelector('[role="alert"]')).toBeTruthy();
    expect(view.querySelector("input").value).toBe("Send once");
    expect(sendMessage).toHaveBeenCalledTimes(1);
    await click("Send");
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(view.querySelector("input").value).toBe("");
});

test("offers a manual party link when clipboard access is unavailable", async () => {
    writeText.mockRejectedValueOnce(new Error("Blocked"));
    render("party");
    await click("Copy invite link");
    const field = view.querySelector("input");
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe(window.location.origin + "/?lobby=1&group=abc123");
    expect(groupAction).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
});

test("older rooms only offer a clearly labelled public link", async () => {
    render("party", { groupsSupported: false, groups: [] });
    expect(view.textContent).toContain("public lobby");
    expect(view.textContent).not.toContain("Copy invite link");
    await click("Copy lobby link");
    expect(writeText).toHaveBeenCalledWith(
        window.location.origin + "/?lobby=1"
    );
    expect(groupAction).not.toHaveBeenCalled();
});

test("shows one recent line and opens the correct conversation without exposing direct text", async () => {
    const dock = document.createElement("div");
    const recent = {
        id: "1",
        sessionId: peer.id,
        name: "Sam",
        text: "Hello",
        sentAt: 12,
    };
    const direct = {
        ...recent,
        id: "2",
        recipientId: me.id,
        text: "Private details",
        sentAt: 16,
    };
    const other = {
        ...recent,
        id: "3",
        recipientId: "other-peer",
        text: "Not ours",
        sentAt: 19,
    };
    const groups = [
        { ...party, messages: [{ ...party.messages[0], sentAt: 13 }] },
    ];
    const data = { groups, messages: [recent, direct, other] };
    render(undefined, { groups, messages: [recent] }, dock);
    expect(dock.textContent).toContain("Party only");
    render(undefined, data, dock);
    expect(dock.querySelectorAll("button")).toHaveLength(1);
    expect(dock.textContent).toContain("Direct message");
    expect(dock.textContent).not.toMatch(/Private details|Party only|Not ours/);
    await act(async () => dock.querySelector("button").click());
    expect(openSocial).toHaveBeenCalledWith("chat");
    render("chat", data, dock);
    expect(view.textContent).toContain("Private details");
    expect(view.querySelector(".quick-actions")).toBeNull();
    expect(document.activeElement).toBe(view.querySelector("input"));
    render(undefined, { groups: [], messages: [recent] }, dock);
    expect(view.querySelector("dialog")).toBeNull();
    expect(dock.textContent).toContain("Hello");
    render(undefined, { status: "offline" }, dock);
    expect(dock.childElementCount).toBe(0);
});

test("outside taps dismiss chat without blocking the thumbnail, and closing preserves the draft", () => {
    const tile = document.createElement("button");
    document.body.appendChild(tile);
    try {
        render("chat");
        type("Wait here");
        const tap = new Event("pointerdown", {
            bubbles: true,
            cancelable: true,
        });
        act(() => {
            tile.dispatchEvent(tap);
        });
        expect(tap.defaultPrevented).toBe(false);
        expect(close).toHaveBeenCalledTimes(1);
        render(undefined);
        expect(view.childElementCount).toBe(0);
        act(() => {
            tile.dispatchEvent(tap);
        });
        expect(close).toHaveBeenCalledTimes(1);
        render("party");
        expect(view.querySelector("input").value).toBe("Wait here");
    } finally {
        tile.remove();
    }
});

test("an outgoing DM still opens read-only if its recipient left without replying", async () => {
    const dock = document.createElement("div");
    const data = {
        players: [me],
        messages: [
            {
                id: "out",
                sessionId: me.id,
                recipientId: peer.id,
                text: "On my way",
                sentAt: 21,
            },
        ],
    };
    render(undefined, data, dock);
    expect(dock.textContent).not.toContain("On my way");
    await act(async () => dock.querySelector("button").click());
    render("chat", data, dock);
    expect(view.querySelector('[role="log"]').textContent).toContain(
        "On my way"
    );
    expect(view.textContent).toContain(
        "This person is no longer in the lobby."
    );
    expect(view.textContent).not.toContain("Global");
    expect(view.querySelector("form")).toBeNull();
});
