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
    search: jest.fn(),
    details: jest.fn(),
    action: "Play",
    launch: jest.fn(),
    back: jest.fn(),
    chat: jest.fn(),
    unread: 0,
};

test("Party is the last header tool and Chat is between Controls and sound", () => {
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
                        party={party}
                        partyOpen
                        warm={jest.fn()}
                        enter={jest.fn()}
                    />
                </header>
                <Footer {...footer} />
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
        "Party",
    ]);
    expect(labels("footer .utility button")).toEqual([
        "Controls",
        "Chat",
        "Enable sound",
    ]);
    const trigger = view.querySelector<HTMLButtonElement>(
        "[data-console-party]"
    );
    expect(trigger.previousElementSibling).toBe(view.querySelector(".clock"));
    expect(trigger.nextElementSibling).toBeNull();
    expect(trigger.title).toBe("Party");
    expect(trigger.textContent).toBe("");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    trigger.click();
    expect(party).toHaveBeenCalledTimes(1);
    view.querySelector<HTMLButtonElement>("[data-console-chat]").click();
    expect(footer.chat).toHaveBeenCalledTimes(1);
});

test("a compact badge describes the full unread count and clears at zero", () => {
    act(() => root.render(<Footer {...footer} unread={127} />));
    const chat = view.querySelector('[aria-label="Chat"]');
    expect(chat.querySelector(".unread").textContent).toBe("99+");
    expect(
        document.getElementById(chat.getAttribute("aria-describedby"))
            .textContent
    ).toBe("127 unread");
    act(() => root.render(<Footer {...footer} />));
    expect(chat.querySelector(".unread")).toBeNull();
    expect(chat.hasAttribute("aria-describedby")).toBe(false);
});
