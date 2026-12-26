/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Footer, Tabs, Tools } from "./Chrome";

jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: ({ spaceEntrance, ...props }) => <a {...props} />,
}));

const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
});
beforeEach(() => {
    root = createRoot(view);
});
afterEach(() => act(() => root.unmount()));
afterAll(() => view.remove());

const footer = {
    current: null,
    hints: true,
    muted: true,
    toggle: jest.fn(),
    details: jest.fn(),
    action: "Play",
    launch: jest.fn(),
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

test("Party is the only player shortcut and the footer keeps sound and About", () => {
    const party = jest.fn();
    act(() =>
        root.render(
            <>
                <header>
                    <Tabs
                        hints
                        tabs={["Games", "Galleries"]}
                        active="Games"
                        select={jest.fn()}
                    />
                    <Tools
                        search={jest.fn()}
                        warm={jest.fn()}
                        enter={jest.fn()}
                    />
                </header>
                <Footer {...footer} party={party} partyOpen />
            </>
        )
    );
    const labels = (selector: string) =>
        Array.from(
            view.querySelectorAll(selector),
            (el) => el.getAttribute("aria-label") || el.textContent
        );
    expect(labels("header button")).toEqual([
        "Games",
        "Galleries",
        "Create",
        "Search",
        "Jump In",
    ]);
    expect(labels("footer .utility button, footer .utility a")).toEqual([
        "Party and chat",
        "Enable sound",
        "About Oncyber",
    ]);
    const trigger = view.querySelector<HTMLButtonElement>(
        "[data-console-party]"
    );
    expect(view.querySelector(".clock")).toBeNull();
    expect(view.querySelector("[data-console-chat]")).toBeNull();
    expect(trigger.title).toBe("Party and chat");
    expect(trigger.textContent).toBe("Party");
    expect(view.querySelector('[aria-label="Controls"]')).toBeNull();
    expect(view.querySelector('[aria-label="View all"]')).toBeNull();
    expect(view.querySelectorAll('[aria-label="Search"]')).toHaveLength(1);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    trigger.click();
    expect(party).toHaveBeenCalledTimes(1);
});

test("a round button left of Party opens the chat, and is the way out of it", () => {
    const toggle = jest.fn();
    const chat = { open: false, unread: 127, toggle };
    act(() => root.render(<Footer {...footer} chat={chat} />));
    const [button, party] = view.querySelectorAll<HTMLButtonElement>(
        ".utility .social button"
    );
    expect(button.getAttribute("aria-label")).toBe("Chat");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // Party is only about people then.
    expect(party.getAttribute("aria-label")).toBe("Party");
    expect(button.querySelector(".unread").textContent).toBe("99+");
    expect(described(button)).toEqual(["127 unread"]);
    act(() => button.click());
    expect(toggle).toHaveBeenCalledTimes(1);
    act(() =>
        root.render(<Footer {...footer} chat={{ ...chat, open: true }} />)
    );
    expect(view.querySelector("[data-console-chat]")).toBe(button);
    expect(button.getAttribute("aria-label")).toBe("Close chat");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    // The open chat says itself what is new, and where.
    expect(button.querySelector(".unread")).toBeNull();
    act(() =>
        root.render(<Footer {...footer} chat={{ ...chat, unread: 0 }} />)
    );
    expect(button.querySelector(".unread")).toBeNull();
    expect(button.hasAttribute("aria-describedby")).toBe(false);
});

test("hints only show the active device", () => {
    const render = (hints: boolean, keyboardHints: boolean) => {
        act(() =>
            root.render(
                <Footer
                    {...footer}
                    hints={hints}
                    keyboardHints={keyboardHints}
                />
            )
        );
        return view.querySelector("kbd")?.textContent;
    };
    expect(render(false, false)).toBeUndefined();
    expect(render(false, true)).toBe("Esc");
    expect(render(true, false)).toBe("B");
});

test("Party announces both the player count and waiting invites", () => {
    act(() =>
        root.render(
            <Footer
                {...footer}
                online={2}
                invites={4}
                current={{ title: "Joga3000", href: "/games/hotfoot" } as any}
            />
        )
    );
    const party = view.querySelector("[data-console-party]");
    expect(party.querySelector(".local-count").textContent).toBe("3");
    expect(described(party)).toEqual(["3 in party", "4 invites waiting"]);
    expect(view.querySelector(".shortcuts .search")).toBeNull();
    expect(view.querySelector("[data-launch]").getAttribute("href")).toBe(
        "/games/hotfoot"
    );
});

test.each([
    ["playstation", "Cross", "Square", "L1", "R1"],
    ["xbox", "A", "X", "LB", "RB"],
    ["switch", "A", "Y", "L", "R"],
    ["joy-con-left", "Right button", "Left button", "SL", "SR"],
] as const)(
    "shows the physical %s menu buttons",
    (family, confirm, detail, left, right) => {
        act(() =>
            root.render(
                <>
                    <Tabs
                        hints
                        family={family}
                        tabs={["Games", "Galleries"]}
                        active="Games"
                        select={jest.fn()}
                    />
                    <Footer
                        {...footer}
                        family={family}
                        current={
                            { title: "Hotfoot", href: "/games/hotfoot" } as any
                        }
                    />
                </>
            )
        );
        expect(
            view.querySelector("[data-launch] svg").getAttribute("aria-label")
        ).toBe(confirm);
        expect(
            view.querySelector(".details svg").getAttribute("aria-label")
        ).toBe(detail);
        expect(
            [...view.querySelectorAll("nav kbd")].map((el) => el.textContent)
        ).toEqual([left, right]);
        if (family === "playstation") {
            expect(
                view.querySelector("[data-launch] svg path")?.getAttribute("d")
            ).toBe("M8 8l8 8M16 8l-8 8");
            expect(view.querySelector("[data-launch] svg text")).toBeNull();
        }
    }
);
