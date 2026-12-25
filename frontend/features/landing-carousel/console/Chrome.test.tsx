/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Footer, Tabs, Tools } from "./Chrome";

jest.mock("@components/InAppLink", () => "a");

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
    controls: jest.fn(),
    connected: true,
    hints: true,
    muted: true,
    toggle: jest.fn(),
    details: jest.fn(),
    action: "Play",
    launch: jest.fn(),
    back: jest.fn(),
    partyOpen: false,
    chat: jest.fn(),
    unread: 0,
};

test("Party leads the controller group and the footer never duplicates Search or View all", () => {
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
                <Footer {...footer} chat={party} partyOpen />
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
    expect(labels("footer .utility button")).toEqual([
        "Party and chat",
        "Controls",
        "Enable sound",
    ]);
    const trigger = view.querySelector<HTMLButtonElement>(
        "[data-console-party]"
    );
    expect(view.querySelector(".clock")).toBeNull();
    expect(trigger).toBe(view.querySelector("[data-console-chat]"));
    expect(trigger.title).toBe("Party and chat");
    expect(trigger.textContent).toBe("Party");
    expect(trigger.nextElementSibling.getAttribute("aria-label")).toBe(
        "Controls"
    );
    expect(view.querySelector('[aria-label="View all"]')).toBeNull();
    expect(view.querySelectorAll('[aria-label="Search"]')).toHaveLength(1);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    trigger.click();
    expect(party).toHaveBeenCalledTimes(1);
});

test("a compact badge describes the full unread count and clears at zero", () => {
    act(() => root.render(<Footer {...footer} unread={127} />));
    const chat = view.querySelector('[aria-label="Party and chat"]');
    expect(chat.querySelector(".unread").textContent).toBe("99+");
    expect(
        document.getElementById(chat.getAttribute("aria-describedby"))
            .textContent
    ).toBe("127 unread");
    act(() => root.render(<Footer {...footer} />));
    expect(chat.querySelector(".unread")).toBeNull();
    expect(chat.hasAttribute("aria-describedby")).toBe(false);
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

test("Party counts online companions without adding another action for chat", () => {
    act(() =>
        root.render(
            <Footer
                {...footer}
                online={2}
                current={{ title: "Hotfoot", href: "/games/hotfoot" } as any}
            />
        )
    );
    expect(
        view.querySelector("[data-console-party] .local-count").textContent
    ).toBe("3");
    expect(view.querySelector(".shortcuts .search")).toBeNull();
    expect(view.querySelector("[data-launch]").getAttribute("href")).toBe(
        "/games/hotfoot"
    );
});
