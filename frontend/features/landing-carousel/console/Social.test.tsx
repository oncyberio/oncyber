/** @jest-environment jsdom */
import { act, ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { LocalPlayersProvider } from "@features/local-players/LocalPlayers";
import Social from "./Social";

const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const close = jest.fn(),
    open = jest.fn(),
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
function render(mode: "chat" | "party", patch = {}) {
    const social = { ...connected, ...patch } as unknown as ComponentProps<
        typeof Social
    >["social"];
    act(() =>
        root.render(
            <LocalPlayersProvider enabled>
                <Social {...{ mode, social, close, open }} />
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
            (el.getAttribute("aria-label") || el.textContent.trim()) === label
    );
    await act(async () => button.click());
}
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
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

test("only submits to the chosen conversation and never includes direct messages", async () => {
    render("chat");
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

test("keeps unsent text after failure and never redirects a removed party draft to Global", async () => {
    render("chat");
    await click("Friday");
    type("Do not forward");
    groupAction.mockRejectedValueOnce(new Error("Please wait."));
    await click("Send");
    expect(view.querySelector('[role="alert"]').textContent).toBe(
        "Please wait."
    );
    expect(view.querySelector("input").value).toBe("Do not forward");
    render("chat", { groups: [] });
    expect(view.querySelector("form")).toBeNull();
    await click("Global");
    expect(view.querySelector("input").value).toBe("");
    expect(sendMessage).not.toHaveBeenCalled();
});

test("keeps local setup separate from online parties and chat", () => {
    render("party", { groups: [] });
    expect(view.querySelector("[data-local-launch]").textContent).toContain(
        "Add local player"
    );
    expect(view.querySelector("h3").textContent).toBe("Online party");
    render("chat");
    expect(view.querySelector("[data-local-launch]")).toBeNull();
    expect(view.textContent).not.toContain("Online party");
});

test("creates a party, invites by session ID and copies the lobby join URL", async () => {
    render("party", { groups: [] });
    type(" Friday ");
    await click("Create party");
    expect(groupAction).toHaveBeenCalledWith({
        action: "create",
        name: "Friday",
        memberIds: [],
    });
    render("party");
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
    await click("Party chat");
    expect(open).toHaveBeenCalledWith("chat");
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
    expect(view.querySelector('[aria-label="Invite Alex"]')).toBeNull();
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
