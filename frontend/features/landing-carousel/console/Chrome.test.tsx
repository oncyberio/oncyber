/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { experienceControlIconAsset } from "@ui/components/ExperienceControlIcon";
import { Footer, Tabs, Tools } from "./Chrome";
import { HintProvider, type HintDevice } from "./Hint";

let mockGuests = 0;
jest.mock("@features/local-players/LocalPlayers", () => ({
    useLocalPlayers: () => ({ session: { players: Array(mockGuests) } }),
}));

jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: ({ spaceEntrance, ...props }) => (
        <a data-entrance={spaceEntrance?.title} {...props} />
    ),
}));

const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
});
beforeEach(() => {
    mockGuests = 0;
    jest.clearAllMocks();
    root = createRoot(view);
});
afterEach(() => act(() => root.unmount()));
afterAll(() => view.remove());

const footer = {
    current: null,
    muted: true,
    toggle: jest.fn(),
    details: jest.fn(),
    action: "Play",
    launch: jest.fn(),
    bring: jest.fn(),
    trip: jest.fn(),
    setReady: jest.fn(),
    setDeparting: jest.fn(),
    back: jest.fn(),
    partyOpen: false,
    party: jest.fn(),
};
const described = (button: Element) =>
    button
        .getAttribute("aria-describedby")
        .split(" ")
        .map((id) => {
            const label = document.getElementById(id);
            return label.getAttribute("aria-label") || label.textContent;
        });

const game = { title: "Hotfoot", href: "/games/hotfoot" } as any;
const plan = { kind: "go" as const, label: "Play", href: game.href };
type FooterProps = Partial<ComponentProps<typeof Footer>>;
const render = (props: FooterProps = {}, device: HintDevice = {}) =>
    act(() =>
        root.render(
            <HintProvider value={device}>
                <header>
                    <Tabs
                        tabs={["Games", "Galleries"]}
                        active="Games"
                        select={jest.fn()}
                    />
                    <Tools search={jest.fn()} />
                </header>
                <Footer {...footer} {...props} />
            </HintProvider>
        )
    );
const main = () => view.querySelector<HTMLElement>("[data-launch]");
const note = () => view.querySelector<HTMLElement>(".party-note");
const hints = (selector: string) =>
    Array.from(
        view.querySelectorAll(selector + " [data-hint]"),
        (el) =>
            el.querySelector("svg")?.getAttribute("aria-label") ??
            el.textContent
    );

test("leads to search, the party, sound and About, and nowhere into an empty lobby", () => {
    render({ partyOpen: true });
    const labels = (selector: string) =>
        Array.from(view.querySelectorAll(selector), (el) => {
            const words = el.cloneNode(true) as HTMLElement;
            words
                .querySelectorAll("[data-hint]")
                .forEach((key) => key.remove());
            return el.getAttribute("aria-label") || words.textContent;
        });
    expect(labels("header button")).toEqual([
        "Games",
        "Galleries",
        "Create",
        "Search",
    ]);
    expect(labels("footer .utility > *")).toEqual([
        "Party",
        "Enable sound",
        "About Oncyber",
    ]);
    const party = view.querySelector<HTMLElement>("[data-console-party]");
    expect(party.getAttribute("aria-expanded")).toBe("true");
    act(() => party.click());
    expect(footer.party).toHaveBeenCalledTimes(1);
    // There is nobody to talk to yet.
    expect(view.querySelector("[data-console-chat]")).toBeNull();
    expect(view.querySelector('[aria-label="Controls"]')).toBeNull();
    expect(view.innerHTML).not.toMatch(/Jump In|lobby=1/);
});

test("Home links to About with the same info mark as the page", () => {
    render();
    const link = view.querySelector<HTMLAnchorElement>(
        'footer a[href="/about"]'
    );
    expect(link.getAttribute("aria-label")).toBe("About Oncyber");
    expect(link.querySelector(".about-label").textContent).toBe("About");
    const icon = link.querySelector<HTMLElement>(".experience-control-icon");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.style.maskImage).toContain(experienceControlIconAsset("info"));
});

test("a round button left of Party opens the chat, and is the way out of it", () => {
    const toggle = jest.fn();
    const chat = { open: false, unread: 127, toggle };
    render({ chat });
    const [button, party] = view.querySelectorAll<HTMLButtonElement>(
        ".utility .social button"
    );
    expect(button.getAttribute("aria-label")).toBe("Chat");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(party.hasAttribute("data-console-party")).toBe(true);
    expect(button.querySelector(".unread").textContent).toBe("99+");
    expect(described(button)).toEqual(["127 unread"]);
    act(() => button.click());
    expect(toggle).toHaveBeenCalledTimes(1);
    render({ chat: { ...chat, open: true } });
    expect(view.querySelector("[data-console-chat]")).toBe(button);
    expect(button.getAttribute("aria-label")).toBe("Close chat");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    // The open chat says itself what is new, and where.
    expect(button.querySelector(".unread")).toBeNull();
    render({ chat: { ...chat, unread: 0 } });
    expect(button.querySelector(".unread")).toBeNull();
    expect(button.hasAttribute("aria-describedby")).toBe(false);
});

test("solo Party keeps its name, shortcut and controller hint on the same button", () => {
    render();
    const party = view.querySelector<HTMLButtonElement>("[data-console-party]");
    expect(party.hasAttribute("data-quiet")).toBe(true);
    expect(party.title).toBe("Party");
    expect(party.getAttribute("aria-label")).toBe("Party");
    expect(party.getAttribute("aria-keyshortcuts")).toBe("P");
    expect(hints("[data-console-party]")).toEqual(["P"]);
    act(() => party.click());
    expect(footer.party).toHaveBeenCalledTimes(1);
    render({ partyOpen: true }, { controller: "xbox" });
    expect(view.querySelector("[data-console-party]")).toBe(party);
    expect(party.hasAttribute("data-quiet")).toBe(false);
    expect(hints("[data-console-party]")).toEqual(["View"]);
});

test("Party stands out for a host, friends, invitations or another local player", () => {
    for (const props of [{ inParty: true }, { friends: 1 }, { invites: 1 }]) {
        render(props);
        expect(
            view.querySelector("[data-console-party][data-quiet]")
        ).toBeNull();
    }
    mockGuests = 1;
    render();
    const party = view.querySelector("[data-console-party]");
    expect(party.hasAttribute("data-quiet")).toBe(false);
    expect(described(party)).toEqual(["2 local players"]);
});

test("Party announces both how many are in and who is asking", () => {
    render({ friends: 2, invites: 1 });
    const party = view.querySelector("[data-console-party]");
    expect(party.querySelector(".local-count").textContent).toBe("3");
    expect(described(party)).toEqual(["3 in party", "1 invitation"]);
    render();
    expect(party.hasAttribute("aria-describedby")).toBe(false);
});

test("Search keeps a centred slash on keyboards and its own controller button", () => {
    render({}, { keyboard: true });
    const search = view.querySelector("header .find");
    expect(search.getAttribute("aria-keyshortcuts")).toBe("/");
    expect(search.querySelector(".slash title").textContent).toBe("/");
    render({}, { controller: "xbox" });
    expect(search.querySelector(".slash")).toBeNull();
    expect(hints("header .find")).toEqual(["Y"]);
});

test("every main action shows its key, and the button once a controller is used", () => {
    const shown = () => [
        hints("nav"),
        hints("header .find"),
        hints("[data-console-party]"),
        hints(".details"),
        hints("[data-launch]"),
    ];
    render({ current: game, plan });
    expect(shown()).toEqual([["Q", "E"], ["/"], ["P"], ["I"], ["↵"]]);
    expect(main().getAttribute("aria-label")).toBeNull();
    render({ current: game, plan }, { controller: "xbox" });
    expect(shown().at(-1)).toEqual(["A"]);
    render({ showBack: true });
    expect(hints(".shortcuts")).toEqual(["Esc"]);
    render({ showBack: true }, { controller: "xbox" });
    expect(hints(".shortcuts")).toEqual(["B"]);
});

test.each([
    ["playstation", "Cross", "Square", "L1", "R1"],
    ["xbox", "A", "X", "LB", "RB"],
    ["switch", "A", "Y", "L", "R"],
    ["joy-con-left", "Right button", "Left button", "SL", "SR"],
] as const)(
    "shows the physical %s menu buttons",
    (controller, confirm, detail, left, right) => {
        render({ current: game, plan }, { controller });
        expect(hints("[data-launch]")).toEqual([confirm]);
        expect(hints(".details")).toEqual([detail]);
        expect(hints("nav")).toEqual([left, right]);
        if (controller === "playstation") {
            expect(main().querySelector("svg path").getAttribute("d")).toBe(
                "M8 8l8 8M16 8l-8 8"
            );
            expect(main().querySelector("svg text")).toBeNull();
        }
    }
);

test("the main button plays, plainly, or opens a template", () => {
    render({ current: game, plan });
    expect(main().getAttribute("href")).toBe("/games/hotfoot");
    expect(main().dataset.entrance).toBe("Hotfoot");
    // Words and a key, no picture.
    expect(main().textContent).toBe("↵Play");
    expect(main().querySelector("svg, img")).toBeNull();
    render({
        current: { ...game, templateStatus: "free" },
        action: "Use template",
    });
    act(() => main().click());
    expect(footer.launch).toHaveBeenCalledTimes(1);
});

test("the leader takes the party along, once, and hears when it couldn't", () => {
    const bring = {
        ...plan,
        kind: "bring" as const,
        note: { kind: "count" as const, ready: 2, count: 4 },
    };
    render({ current: game, plan: bring, action: "Play together" });
    expect(main().tagName).toBe("BUTTON");
    expect(note().textContent).toBe("2 of 4 ready");
    act(() => main().click());
    expect(footer.bring).toHaveBeenCalledTimes(1);
    render({
        current: game,
        plan: { ...bring, note: { ...bring.note, ready: 4 } },
        action: "Starting…",
        starting: true,
    });
    expect(note().textContent).toBe("Everyone is ready.");
    expect(main().getAttribute("aria-disabled")).toBe("true");
    act(() => main().click());
    expect(footer.bring).toHaveBeenCalledTimes(1);
    const retry = jest.fn();
    render({
        current: game,
        plan: bring,
        failure: { at: "play", message: "Couldn’t take your party.", retry },
    });
    const alert = view.querySelector('[role="alert"]');
    expect(alert.textContent).toContain("Couldn’t take your party.");
    act(() => alert.querySelector("button").click());
    expect(retry).toHaveBeenCalledTimes(1);
});

test("on an older lobby the party goes by a trip", () => {
    render({ current: game, plan: { ...plan, kind: "trip" } });
    act(() => main().click());
    expect(footer.trip).toHaveBeenCalledTimes(1);
    expect(footer.bring).not.toHaveBeenCalled();
    // To a gallery the visitor goes alone, unless they ask the others.
    render({ current: game, plan: { ...plan, note: { kind: "trip" } } });
    expect(note().textContent).toBe("Invite party");
    act(() => note().click());
    expect(footer.trip).toHaveBeenCalledTimes(2);
});

test("a member gets ready and is told whom they wait for", () => {
    const waiting = (ready: boolean) => ({
        ...plan,
        note: { kind: "ready" as const, ready, leader: "Sam" },
    });
    render({ current: game, plan: waiting(false), action: "Play alone" });
    expect(main().textContent).toContain("Play alone");
    expect(note().textContent).toBe("I’m ready");
    act(() => note().click());
    expect(footer.setReady).toHaveBeenLastCalledWith(true);
    render({ current: game, plan: waiting(true) });
    expect(note().textContent).toBe("ReadyWaiting for Sam");
    expect(note().getAttribute("aria-pressed")).toBe("true");
    act(() => note().click());
    expect(footer.setReady).toHaveBeenLastCalledWith(false);
});

test("leads to the others' game, and says why one isn't for this many", () => {
    render({
        current: game,
        plan: {
            ...plan,
            note: { kind: "join", title: "Hoops", href: "/games/hoops?room=1" },
        },
    });
    expect(note().textContent).toBe("Join Hoops");
    expect(note().getAttribute("href")).toBe("/games/hoops?room=1");
    const reason = (text: string, people: number) =>
        render({
            current: game,
            plan: { ...plan, note: { kind: "reason", text, people } },
        });
    reason("Up to 2 players", 4);
    expect(note().textContent).toBe("Up to 2 players, you are 4");
    reason("Needs 3 players", 1);
    expect(note().textContent).toBe("Needs 3 players");
});
