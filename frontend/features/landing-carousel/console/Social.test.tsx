/** @jest-environment jsdom */
import { act, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import Social from "./Social";

type Props = ComponentProps<typeof Social>;
const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const close = jest.fn(),
    retry = jest.fn(),
    openSocial = jest.fn(),
    onView = jest.fn();
const sendMessage = jest.fn(),
    groupAction = jest.fn();
const me = { id: "me", name: "Alex", isLocal: true };
const peer = { id: "other", name: "Alex" };
const party = {
    id: "friends",
    name: "Friday",
    ownerId: me.id,
    joinCode: "abc123",
    members: [me, peer],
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
    groups: [party],
    messages: [
        { id: "g", name: "Chris", text: "Public" },
        { id: "d", name: "Pat", recipientId: me.id, text: "Secret DM" },
    ],
    players: [me, peer],
    retry,
    sendMessage,
    groupAction,
};
/** SocialSession.tsx keeps the conversation, so that the Party page can open one. */
function Chat({ start, ...props }: Partial<Props> & { start?: string }) {
    const [thread, setThread] = useState(start);
    return (
        <Social
            {...(props as Props)}
            {...{ close, openSocial, onView, thread }}
            onThread={setThread}
        />
    );
}
function render(
    mode: Props["mode"],
    patch = {},
    {
        key = "one",
        ...props
    }: Partial<Props> & { key?: string; start?: string } = {}
) {
    const social = { ...connected, ...patch } as unknown as Props["social"];
    act(() => root.render(<Chat key={key} {...{ mode, social }} {...props} />));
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
const button = (label: string) =>
    Array.from(view.querySelectorAll("button")).find(
        (el) =>
            (el.getAttribute("aria-label") ||
                el.querySelector("bdi")?.textContent ||
                el.textContent.trim()) === label
    );
const click = (label: string) => act(async () => button(label).click());
const field = () => view.querySelector<HTMLInputElement>("form input");
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
    HTMLDialogElement.prototype.show = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
});
beforeEach(() => {
    jest.clearAllMocks();
    root = createRoot(view);
    groupAction.mockResolvedValue({ groupId: party.id });
    sendMessage.mockReturnValue(true);
});
afterEach(() => act(() => root.unmount()));
afterAll(() => view.remove());

test("opens on the party with friends in it, and on everyone without", () => {
    render("chat");
    expect(button("Friday").getAttribute("aria-pressed")).toBe("true");
    expect(field().placeholder).toBe("Message party");
    expect(onView).toHaveBeenLastCalledWith("group:friends");
    render("chat", { groups: [{ ...party, members: [me] }] }, { key: "two" });
    expect(button("Global").getAttribute("aria-pressed")).toBe("true");
    expect(field().placeholder).toBe("Message the lobby");
    expect(onView).toHaveBeenLastCalledWith("global");
    render(undefined, {}, { key: "two" });
    expect(onView).toHaveBeenLastCalledWith("");
});

test("only submits to the chosen conversation and never includes direct messages", async () => {
    render("chat");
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
        render("chat");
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
    render("chat");
    type("Do not forward");
    groupAction.mockRejectedValueOnce(new Error("Please wait."));
    await click("Send");
    expect(view.querySelector('[role="alert"]').textContent).toBe(
        "Please wait."
    );
    expect(field().value).toBe("Do not forward");
    render("chat", { groups: [] });
    expect(view.querySelector("form")).toBeNull();
    expect(view.textContent).toContain("That party is unavailable.");
    await click("Global");
    expect(field().value).toBe("");
    // What went wrong there says nothing about here.
    expect(view.querySelector('[role="alert"]')).toBeNull();
    expect(sendMessage).not.toHaveBeenCalled();
});

test("restores focus to the Chat button after a touch dismissal", () => {
    const opener = document.createElement("button");
    opener.dataset.consoleChat = "";
    document.body.appendChild(opener);
    try {
        render("chat");
        expect(document.activeElement).toBe(field());
        render(undefined);
        expect(document.activeElement).toBe(opener);
    } finally {
        opener.remove();
    }
});

test("keeps direct messages between online peers, never local seats, a party or Global", async () => {
    const session = {
        players: [me, peer, { id: "local-2", isLocal: true, name: "Guest 2" }],
        messages: [
            ...connected.messages,
            {
                id: "in",
                name: "Alex",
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
    render("chat", session);
    expect(view.textContent).toContain("Party only");
    expect(button("Guest 2")).toBeUndefined();
    await click("Alex");
    expect(view.textContent).toContain("Incoming");
    expect(view.textContent).toContain("Outgoing");
    expect(view.textContent).not.toMatch(
        /Public|Party only|Not ours|Secret DM/
    );
    type("Hello Alex");
    await click("Send");
    expect(sendMessage).toHaveBeenCalledWith("Hello Alex", peer.id);
    expect(document.activeElement).toBe(field());
    expect(groupAction).not.toHaveBeenCalled();
    type("Private draft");
    render("chat", { ...session, players: [me] });
    expect(view.textContent).toContain("Incoming");
    expect(view.querySelector("form")).toBeNull();
    await click("Global");
    expect(field().value).toBe("");
    expect(sendMessage).toHaveBeenCalledTimes(1);
    // The conversation stays among the others, to go back to.
    expect(button("Alex")).toBeTruthy();
});

test("counts what is unread on its conversation, and leads to the Party page", async () => {
    render(
        "chat",
        {},
        {
            start: "global",
            unread: { "group:friends": 3 },
            notices: <article>Kim invited you to Hoops.</article>,
        }
    );
    expect(button("Friday").textContent).toBe("Friday3");
    expect(button("Global").textContent).toBe("Global");
    expect(view.querySelector(".notices").textContent).toBe(
        "Kim invited you to Hoops."
    );
    await click("Party");
    expect(openSocial).toHaveBeenCalledWith("party");
});

test("shows connection status, offers retry and handles Escape", async () => {
    render("chat", { status: "connecting" });
    expect(view.textContent).toContain("Connecting");
    render("chat", { status: "offline" });
    expect(document.activeElement.closest("dialog")).toBeTruthy();
    await click("Retry");
    expect(retry).toHaveBeenCalled();
    render("chat", { status: "offline", stopped: "removed" });
    expect(button("Retry")).toBeUndefined();
    act(() => {
        view.querySelector("dialog").dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
    });
    expect(close).toHaveBeenCalled();
});

test("retains a rejected global message for an explicit retry", async () => {
    sendMessage.mockReturnValueOnce(false);
    render("chat", { groups: [] });
    type("Send once");
    await click("Send");
    expect(view.querySelector('[role="alert"]')).toBeTruthy();
    expect(field().value).toBe("Send once");
    expect(sendMessage).toHaveBeenCalledTimes(1);
    await click("Send");
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(field().value).toBe("");
    expect(view.querySelector('[role="alert"]')).toBeNull();
});

test("shows one recent line and opens the correct conversation without exposing direct text", async () => {
    const chatDock = document.createElement("div");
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
    render(undefined, { groups, messages: [recent] }, { chatDock });
    expect(chatDock.textContent).toContain("Party only");
    render(undefined, data, { chatDock });
    expect(chatDock.querySelectorAll("button")).toHaveLength(1);
    expect(chatDock.textContent).toContain("Direct message");
    expect(chatDock.textContent).not.toMatch(
        /Private details|Party only|Not ours/
    );
    await act(async () => chatDock.querySelector("button").click());
    expect(openSocial).toHaveBeenCalledWith("chat");
    render("chat", data, { chatDock });
    expect(view.textContent).toContain("Private details");
    expect(document.activeElement).toBe(field());
    // It gives its place to the chat, and to the Party page.
    expect(chatDock.querySelector("button").hidden).toBe(true);
    render("party", data, { chatDock });
    expect(chatDock.querySelector("button").hidden).toBe(true);
    expect(view.querySelector("dialog")).toBeNull();
    render(undefined, { groups: [], messages: [recent] }, { chatDock });
    expect(view.querySelector("dialog")).toBeNull();
    expect(chatDock.textContent).toContain("Hello");
    render(undefined, { status: "offline" }, { chatDock });
    expect(chatDock.childElementCount).toBe(0);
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
        // The Party page doesn't throw it away either.
        render("party");
        render("chat");
        expect(field().value).toBe("Wait here");
    } finally {
        tile.remove();
    }
});

test("an outgoing DM still opens read-only if its recipient left without replying", async () => {
    const chatDock = document.createElement("div");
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
    render(undefined, data, { chatDock });
    expect(chatDock.textContent).not.toContain("On my way");
    await act(async () => chatDock.querySelector("button").click());
    render("chat", data, { chatDock });
    expect(view.querySelector('[role="log"]').textContent).toContain(
        "On my way"
    );
    expect(view.textContent).toContain(
        "This person is no longer in the lobby."
    );
    expect(button("Direct message").getAttribute("aria-pressed")).toBe("true");
    expect(view.querySelector("form")).toBeNull();
});
