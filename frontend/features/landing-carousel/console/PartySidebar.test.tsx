/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LocalPlayersProvider } from "@features/local-players/LocalPlayers";
import {
    joinLocalPlayer,
    resetLocalPlayers,
} from "@features/controller/localPlayers";
import type { PartyLine } from "@features/party/partyLine";
import { PartyInvitations } from "./PartyInvitations";
import PartySidebar from "./PartySidebar";
import { partyLine, partyOf, person } from "./party.fixture";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isSignedIn: false }),
}));
jest.mock(
    "next/dynamic",
    () => () => require("@features/local-players/PlayerSetup").default
);
jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: ({ spaceEntrance, ...props }) => <a {...props} />,
}));

type Props = ComponentProps<typeof PartySidebar>;
const invited = "http://localhost/?party=abc123";
const writeText = jest.fn(),
    retry = jest.fn(),
    chat = jest.fn(),
    close = jest.fn(),
    onPerson = jest.fn();
const sam = { id: "sam", name: "Sam" };
const lobby = {
    status: "connected",
    sessionId: "me",
    players: [{ id: "me", name: "Alex", isLocal: true }, sam],
    groups: [],
    messages: [],
    retry,
};
const leading = (...others: ReturnType<typeof person>[]) =>
    partyOf([person("me", { leader: true }), ...others]);

let root: Root;
const container = document.createElement("div");
const dialog = () =>
    document.querySelector<HTMLElement>('[data-console-dialog="party"]');
const named = (name: string) =>
    Array.from(dialog().querySelectorAll<HTMLElement>("button, a")).find(
        (el) => (el.getAttribute("aria-label") || el.textContent) === name
    );
const press = (name: string) => act(async () => named(name).click());
const words = () => dialog().textContent;
const section = (title: string) =>
    Array.from(dialog().querySelectorAll("section")).find(
        (el) => el.querySelector("h3")?.textContent === title
    );
function show(line: PartyLine | null, patch: Partial<Props> = {}, social = {}) {
    act(() =>
        root.render(
            <LocalPlayersProvider enabled>
                <PartyInvitations
                    line={line}
                    social={{ ...lobby, ...social } as any}
                >
                    <PartySidebar
                        line={line}
                        social={{ ...lobby, ...social } as any}
                        chat={chat}
                        onPerson={onPerson}
                        close={close}
                        {...patch}
                    />
                </PartyInvitations>
            </LocalPlayersProvider>
        )
    );
}

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(container);
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
    Object.defineProperty(navigator, "clipboard", { value: { writeText } });
    // jsdom lays nothing out: everything counts as shown.
    HTMLElement.prototype.getClientRects = () => [{}] as any;
});
beforeEach(() => {
    jest.clearAllMocks();
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    resetLocalPlayers();
    jest.useRealTimers();
});
afterAll(() => container.remove());

test("the first connection keeps the invitation above lobby progress and keyboard focus inside", () => {
    const line = partyLine();
    show(line, {}, { status: "connecting", sessionId: "", players: [] });
    const sidebar = dialog();
    const local = named("Play locally");
    const status = sidebar.querySelector(".connection");
    expect(
        local.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(words()).toContain("Play together");
    expect(document.activeElement).toBe(named("Invite with a link"));
    const portrait = () =>
        sidebar.querySelector(".faces img")?.getAttribute("src");
    const placeholder = portrait();
    expect(placeholder).toBeTruthy();
    local.focus();
    show(line, {}, { players: [lobby.players[0]] });
    expect(dialog()).toBe(sidebar);
    expect(portrait()).toBe(placeholder);
    expect(document.activeElement).toBe(local);
    expect(words()).not.toContain("Connecting…");
    expect(line.create).not.toHaveBeenCalled();
});

test("automatic retries keep the invitation, local controls and one status in place", async () => {
    const line = partyLine();
    const pending = { players: [], sessionId: "" };
    show(line, {}, { ...pending, status: "connecting" });
    const sidebar = dialog();
    const progress = sidebar.querySelector(".connection");
    const invite = named("Invite with a link");
    const local = named("Play locally");
    await press("Invite with a link");
    local.focus();
    for (const status of ["offline", "connecting", "offline", "connecting"]) {
        show(line, {}, { ...pending, status, retrying: true });
        expect(dialog()).toBe(sidebar);
        expect(dialog().querySelector(".connection")).toBe(progress);
        expect(progress.textContent).toBe("Reconnecting…");
        expect(dialog().querySelector('[role="alert"]')).toBeNull();
        expect(named("Starting a party…")).toBe(invite);
        expect(document.activeElement).toBe(local);
    }
    await act(async () => show({ ...line, view: leading() }));
    expect(named("Link copied")).toBe(invite);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(local);
    expect(words()).not.toContain("Reconnecting…");
});

test("a recovered socket does not remount the local controls", () => {
    const line = partyLine();
    show(line);
    const local = named("Play locally");
    local.focus();
    show(
        line,
        {},
        { status: "offline", sessionId: "", players: [], retrying: true }
    );
    expect(document.activeElement).toBe(local);
    show(line, {}, { sessionId: "another-seat" });
    expect(document.activeElement).toBe(local);
});

test("a first visit alone explains Chats and offers one link, created only on press", async () => {
    const line = partyLine();
    const alone = { players: [lobby.players[0]] };
    show(line, {}, alone);
    const help = () => dialog().querySelector(".chat-help");
    expect(section("In the lobby").contains(help())).toBe(true);
    expect(help().textContent).toMatch(
        /chat box.*create a party.*direct message/
    );
    expect(dialog().querySelectorAll("[data-invite-link]")).toHaveLength(1);
    expect(dialog().querySelector("[data-invite-person]")).toBeNull();
    expect(document.activeElement).toBe(named("Invite with a link"));
    expect(line.create).not.toHaveBeenCalled();
    show(line);
    expect(help()).toBeNull();
    expect(named("Invite Sam")).toBeTruthy();
    show(line, {}, alone);
    await press("Invite with a link");
    expect(line.create).toHaveBeenCalledTimes(1);
    await act(async () => show({ ...line, view: leading() }, {}, alone));
    expect(help()).toBeNull();
    expect(writeText).toHaveBeenCalledWith(invited);
    show(line, {}, alone);
    expect(help()).toBeNull();
    expect(named("Invite with a link")).toBeTruthy();
});

test("offline, retry replaces an unavailable invitation and local play stays available", async () => {
    const line = partyLine();
    show(line, {}, { status: "offline", players: [] });
    expect(dialog().querySelector(".chat-help")).toBeNull();
    expect(named("Invite with a link")).toBeUndefined();
    expect(named("Play locally")).toBeTruthy();
    expect(dialog().querySelectorAll('[role="alert"]')).toHaveLength(1);
    await press("Retry");
    expect(retry).toHaveBeenCalledTimes(1);
    show(line, {}, { players: [] });
    expect(named("Invite with a link")).toBeTruthy();
    expect(line.create).not.toHaveBeenCalled();
});

test("everyone has the face of the avatar that stands on the floor", () => {
    const regular = (name: string) => `/models/regulars/${name}`;
    const faces = (el: Element) =>
        Array.from(el.querySelectorAll("img"), (img) =>
            img.getAttribute("src")
        );
    const me = regular("orange.webp");
    const people = [
        { id: "me", name: "Alex", isLocal: true },
        // What the lobby gives to everyone without a picture.
        {
            ...sam,
            avatar: regular("summer.webp"),
            vrmUrl: regular("tide.vrm"),
        },
        { id: "kim", name: "Kim", avatar: "/kim.png", vrmUrl: "" },
    ];
    show(partyLine(), { face: me }, { status: "connecting", players: [] });
    expect(faces(dialog().querySelector(".faces"))).toEqual([me]);
    show(partyLine(), { face: me }, { players: people });
    expect(faces(dialog().querySelector(".faces"))).toEqual([me]);
    // A picture of their own goes before it.
    expect(faces(section("In the lobby"))).toEqual([
        regular("tide.webp"),
        "/kim.png",
    ]);
    const tide = person("sam", { vrmUrl: regular("tide.vrm") });
    show(partyLine({ view: leading(tide) }), { face: me });
    const both = [me, regular("tide.webp")];
    expect(faces(dialog().querySelector(".faces"))).toEqual(both);
    expect(faces(section("In the party"))).toEqual(both);
});

test("a pending first invitation survives connecting, then clears on disconnect", async () => {
    const line = partyLine();
    show(line, {}, { status: "connecting", sessionId: "", players: [] });
    const sidebar = dialog();
    await press("Invite with a link");
    show(line);
    expect(words()).toContain("Starting a party…");
    await act(async () => show({ ...line, view: leading() }));
    expect(writeText).toHaveBeenCalledWith(invited);
    expect(named("Link copied")).toBeTruthy();
    show(line, {}, { status: "offline", sessionId: "", players: [] });
    expect(named("Link copied")).toBeUndefined();
    expect(dialog()).toBe(sidebar);
});

test("one press starts a party and copies its link, even when the page hears of the party later", async () => {
    const line = partyLine();
    show(line);
    expect(document.activeElement).toBe(named("Invite with a link"));
    expect(line.create).not.toHaveBeenCalled();
    await press("Invite with a link");
    expect(line.create).toHaveBeenCalledTimes(1);
    expect(words()).toContain("Starting a party…");
    // Another party's news must not put its link on the clipboard.
    await act(async () =>
        show({
            ...line,
            view: partyOf([person("me")], { id: "other", joinCode: "wrong" }),
        })
    );
    expect(writeText).not.toHaveBeenCalled();
    await act(async () => show({ ...line, view: leading() }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(invited);
    expect(named("Link copied")).toBeTruthy();
    expect(words()).toContain("Anyone with this link can join.");
    expect(words()).toContain("1 of 8");
});

test("copies the link once when the party arrives before the answer", async () => {
    let answer: (id: string) => void;
    const create = jest.fn(
        () => new Promise<string>((resolve) => (answer = resolve))
    );
    const line = partyLine({ create });
    show(line);
    await press("Invite with a link");
    // The same press again, while it is on its way, is the same press.
    await act(async () =>
        dialog().querySelector<HTMLElement>("[data-invite-link]").click()
    );
    await act(async () => show({ ...line, view: leading() }));
    expect(writeText).not.toHaveBeenCalled();
    await act(async () => answer("friday"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls).toEqual([[invited]]);
});

test("closing the page cancels a copy that still waits", async () => {
    const line = partyLine();
    show(line);
    await press("Invite with a link");
    act(() => root.render(null));
    show({ ...line, view: leading() });
    await act(async () => {});
    expect(writeText).not.toHaveBeenCalled();
});

test("without the clipboard the link is there to copy by hand", async () => {
    writeText.mockRejectedValueOnce(new Error("Blocked"));
    show(partyLine({ view: leading(person("sam")) }));
    await press("Copy invite link");
    const field = dialog().querySelector("input");
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe(invited);
    show(partyLine());
    expect(dialog().querySelector("input")).toBeNull();
    expect(named("Invite with a link")).toBeTruthy();
});

test("a party that can't start says why beside the button, and tries again", async () => {
    const create = jest
        .fn()
        .mockRejectedValueOnce(new Error("You are doing that too often."))
        .mockResolvedValue("friday");
    show(partyLine({ create }));
    await press("Invite with a link");
    const alert = dialog().querySelector('[role="alert"]');
    expect(alert.textContent).toContain("You are doing that too often.");
    await press("Retry");
    expect(create).toHaveBeenCalledTimes(2);
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
});

test("a party that never shows up is not waited for for ever", async () => {
    jest.useFakeTimers();
    show(partyLine());
    await press("Invite with a link");
    await act(async () => jest.advanceTimersByTime(8000));
    expect(dialog().querySelector('[role="alert"]').textContent).toContain(
        "Couldn’t start a party. Try again."
    );
    expect(named("Invite with a link")).toBeTruthy();
    expect(writeText).not.toHaveBeenCalled();
});

test("the first invitation by name starts the party, and lapses after two minutes", async () => {
    jest.useFakeTimers();
    const line = partyLine();
    show(line);
    await press("Invite Sam");
    expect(line.create).toHaveBeenCalledTimes(1);
    expect(line.invite).not.toHaveBeenCalled();
    const started = { ...line, view: leading() };
    await act(async () => show(started));
    expect(line.invite).toHaveBeenCalledWith("sam");
    const again = named("Sam is invited");
    expect(again.textContent).toBe("Invited");
    show(
        started,
        {},
        { status: "offline", retrying: true, sessionId: "", players: [] }
    );
    expect(named("Invite Sam")).toBeUndefined();
    show(started);
    await press("Sam is invited");
    expect(line.invite).toHaveBeenCalledTimes(1);
    act(() => jest.advanceTimersByTime(120_000));
    expect(named("Invite Sam").textContent).toBe("Invite");
});

test("the leader sees who is ready and can hand the party over", async () => {
    const line = partyLine({
        view: leading(person("sam", { ready: true }), person("kim")),
    });
    show(line);
    expect(words()).toContain("Friday");
    expect(words()).toContain("2 of 3 ready");
    expect(section("In the party").textContent).toMatch(
        /MeYou · Leader.*Sam.*Ready.*Kim/
    );
    // There is nothing to be ready for when you are the one who starts.
    expect(named("I’m ready")).toBeUndefined();
    expect(named("Make leader")).toBeUndefined();
    const row =
        section("In the party").querySelector<HTMLElement>("[aria-expanded]");
    await act(async () => row.click());
    expect(row.getAttribute("aria-expanded")).toBe("true");
    line.makeLeader.mockRejectedValueOnce(new Error("Sam just left."));
    await press("Make leader");
    expect(line.makeLeader).toHaveBeenCalledWith("sam");
    expect(dialog().querySelector(".doing [role=alert]").textContent).toContain(
        "Sam just left."
    );
    show({
        ...line,
        view: leading(
            person("sam", { ready: true }),
            person("kim", { ready: true })
        ),
    });
    expect(words()).toContain("Everyone is ready.");
});

test("a member says they are ready and waits for the leader", async () => {
    const following = (ready: boolean) =>
        partyOf([person("sam", { leader: true }), person("me", { ready })]);
    const line = partyLine({ view: following(false) });
    show(line);
    expect(words()).toContain("Sam picks the game.");
    expect(document.activeElement).toBe(named("I’m ready"));
    await press("I’m ready");
    expect(line.setReady).toHaveBeenCalledWith(true);
    show({ ...line, view: following(true) });
    expect(words()).toContain("Waiting for Sam to pick a game.");
    const ready = named("Ready");
    expect(ready.getAttribute("aria-pressed")).toBe("true");
    await press("Ready");
    expect(line.setReady).toHaveBeenLastCalledWith(false);
    // Only the leader adds people by name. The link is everyone's.
    show(line, {}, { players: [...lobby.players, { id: "kim", name: "Kim" }] });
    expect(named("Invite Kim")).toBeUndefined();
    expect(named("Message Kim")).toBeTruthy();
    expect(named("Copy invite link")).toBeTruthy();
    expect(named("Make leader")).toBeUndefined();
});

test("shows who is away or playing, and the way to where the others are", () => {
    show(
        partyLine({
            view: partyOf(
                [
                    person("me", { leader: true }),
                    person("sam", { playing: true }),
                    person("kim", { away: true, ready: true }),
                ],
                {
                    play: {
                        id: "one",
                        destination: {
                            id: "hotfoot",
                            title: "Hotfoot",
                            href: "/games/hotfoot",
                        },
                        href: "/games/hotfoot?room=friday",
                        players: 1,
                        joined: false,
                    },
                }
            ),
        })
    );
    expect(words()).toContain("The party is playing Hotfoot.");
    expect(named("Join Hotfoot").getAttribute("href")).toBe(
        "/games/hotfoot?room=friday"
    );
    const row = (name: string) =>
        Array.from(
            section("In the party").querySelectorAll("[aria-expanded]")
        ).find((el) => el.querySelector("bdi").textContent === name);
    expect(row("Sam").textContent).toContain("Playing");
    expect(row("Kim").textContent).toMatch(/Away$/);
    expect(row("Kim").parentElement.hasAttribute("data-away")).toBe(true);
});

test("an older lobby has no leader and nobody to wait for", async () => {
    const line = partyLine({
        lasting: false,
        view: leading(person("sam", { ready: true })),
    });
    show(line);
    await act(async () =>
        section("In the party")
            .querySelector<HTMLElement>("[aria-expanded]")
            .click()
    );
    expect(words()).not.toMatch(/ready|Ready|Leader|leader/);
    expect(named("Copy invite link")).toBeTruthy();
    expect(named("Leave party")).toBeTruthy();
});

test.each([
    ["without a line to the party", null],
    ["in a lobby without parties", partyLine({ supported: false })],
])(
    "%s it offers the lobby's own link, and nothing of a party",
    async (_, line) => {
        show(line);
        expect(words()).toContain("Parties aren’t available here right now.");
        expect(words()).not.toMatch(/invite link|Invite Sam|Leave party/);
        // People are still there to talk to, and so is a second controller.
        expect(named("Message Sam")).toBeTruthy();
        expect(named("Play locally")).toBeTruthy();
        await press("Copy lobby link");
        expect(writeText).toHaveBeenCalledWith("http://localhost/?lobby=1");
    }
);

test("invitations wait on top, and joining leaves the party with friends", async () => {
    const invites = [
        { id: "1", partyId: "a", partyName: "Chess", from: sam as any },
        {
            id: "2",
            partyId: "b",
            partyName: "Hoops",
            from: { id: "kim", name: "Kim", avatar: "" },
        },
    ];
    const line = partyLine({ invites, view: leading(person("lee")) });
    show(line);
    const cards = Array.from(
        dialog().querySelectorAll<HTMLElement>("[data-party-card]")
    );
    expect(cards.map((card) => card.querySelector("p").textContent)).toEqual([
        "Kim invited you to Hoops.",
        "Sam invited you to Chess.",
    ]);
    expect(cards[0].textContent).toContain("You leave Friday when you join.");
    // The question is what the visitor came for.
    expect(document.activeElement.textContent).toBe("Join party");
    line.answer.mockRejectedValueOnce(new Error("This party is full."));
    await act(async () => cards[0].querySelector("button").click());
    expect(line.answer).toHaveBeenCalledWith("2", true);
    expect(cards[0].querySelector('[role="alert"]').textContent).toContain(
        "This party is full."
    );
    await act(async () => cards[1].querySelectorAll("button")[1].click());
    expect(line.answer).toHaveBeenLastCalledWith("1", false);
});

test("leaves the party, and keeps keys and controllers in the page", async () => {
    const line = partyLine({ view: leading(person("sam")) });
    show(line);
    named("Leave party").focus();
    await press("Leave party");
    expect(line.leave).toHaveBeenCalled();
    show({ ...line, view: null });
    expect(named("Leave party")).toBeUndefined();
    expect(document.activeElement).toBe(named("Invite with a link"));
});

test("a full party asks nobody else in", () => {
    const others = Array.from({ length: 7 }, (_, i) => person("p" + i));
    show(partyLine({ view: leading(...others) }));
    expect(words()).toContain("8 of 8");
    expect(words()).toContain("The party is full.");
    expect(named("Copy invite link")).toBeUndefined();
    expect(named("Invite Sam")).toBeUndefined();
});

test("someone picked on the stage is the first thing in view", async () => {
    const line = partyLine({ view: leading(person("sam"), person("kim")) });
    show(line, { person: "online-kim" });
    expect(document.activeElement.querySelector("bdi").textContent).toBe("Kim");
    expect(named("Make leader")).toBeTruthy();
    // A press on someone beside the page shows them here instead of closing.
    const stage = document.createElement("button");
    stage.dataset.consolePerson = "online-sam";
    document.body.appendChild(stage);
    document.elementsFromPoint = () => [dialog(), stage];
    try {
        act(() => {
            dialog().dispatchEvent(new Event("pointerdown", { bubbles: true }));
        });
        expect(onPerson).toHaveBeenCalledWith("online-sam");
        expect(close).not.toHaveBeenCalled();
        show(line, { person: "online-sam" });
        expect(document.activeElement.querySelector("bdi").textContent).toBe(
            "Sam"
        );
    } finally {
        stage.remove();
        delete document.elementsFromPoint;
    }
});

test("messages go to one person, or to the party for whoever is in a game", async () => {
    const unread = { "direct:sam": 2, "group:friday": 3 };
    const line = partyLine({ view: leading(person("sam"), person("kim")) });
    show(line, { unread, person: "online-sam" });
    const message = named("Message2");
    await act(async () => message.click());
    expect(chat).toHaveBeenLastCalledWith("direct:sam");
    // Kim isn't in the lobby's list, so a direct message wouldn't arrive.
    show(line, { unread, person: "online-kim" });
    const doing = dialog().querySelectorAll<HTMLElement>(".doing");
    await act(async () =>
        doing[doing.length - 1].querySelector("button").click()
    );
    expect(chat).toHaveBeenLastCalledWith("group:friday");
    await press("Party chat3");
    expect(chat).toHaveBeenLastCalledWith("group:friday");
});

test("finds people by name once there are many, those who wrote first", async () => {
    const crowd = "Ada Bo Cy Di Ed Flo Gus".split(" ");
    const players = [
        lobby.players[0],
        { id: "seat", name: "Guest 2", isLocal: true },
        ...crowd.map((name) => ({ id: name, name })),
    ];
    show(partyLine(), { unread: { "direct:Gus": 1 } }, { players });
    const people = section("In the lobby");
    const names = () =>
        Array.from(people.querySelectorAll("bdi"), (el) => el.textContent);
    expect(names()).toEqual(["Gus", "Ada", "Bo", "Cy", "Di", "Ed", "Flo"]);
    const search = people.querySelector<HTMLInputElement>(
        '[aria-label="Find people"]'
    );
    const type = (value: string) =>
        act(() => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value"
            ).set.call(search, value);
            search.dispatchEvent(new Event("input", { bubbles: true }));
        });
    type("d");
    expect(names()).toEqual(["Ada", "Di", "Ed"]);
    type("zzz");
    expect(people.textContent).toContain("No people match your search.");
    // The field stays for as long as it is what hides them.
    show(partyLine(), {}, { players: players.slice(0, 1) });
    expect(search.isConnected).toBe(true);
    type("");
    expect(search.isConnected).toBe(false);
    expect(people.textContent).toContain("No one else is here yet.");
});

test("players on this screen are set up from here, connected or not", async () => {
    const pads = [1, 3].map((index) => ({
        index,
        mapping: "standard",
        connected: true,
        buttons: [],
        axes: [],
    }));
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => pads,
    });
    const controls = jest.fn();
    show(partyLine(), { controls }, { status: "offline", players: [] });
    const here = section("On this screen");
    expect(here.textContent).toContain("Play locally");
    act(() => joinLocalPlayer(3, undefined));
    expect(here.textContent).toMatch(/P2Guest 2Manage/);
    pads.pop();
    act(() => {
        window.dispatchEvent(new Event("gamepaddisconnected"));
    });
    expect(here.textContent).toContain("Controller disconnected");
    expect(here.textContent).toContain("Reconnect");
    Reflect.deleteProperty(navigator, "getGamepads");
    await press("Controls");
    expect(controls).toHaveBeenCalled();
    await press("Add another player");
    expect(document.querySelector("[data-player-setup][open]")).toBeTruthy();
});

test("says how the connection is, and offers to try again unless it was ended", async () => {
    show(partyLine(), {}, { status: "connecting" });
    expect(words()).toContain("Connecting…");
    expect(section("In the lobby")).toBeUndefined();
    show(partyLine(), {}, { status: "offline", error: "" });
    expect(words()).toContain("You’re offline.");
    await press("Retry");
    expect(retry).toHaveBeenCalled();
    show(
        partyLine(),
        {},
        { status: "offline", stopped: "removed", error: "You were removed." }
    );
    expect(words()).toContain("You were removed.");
    expect(named("Retry")).toBeUndefined();
});
