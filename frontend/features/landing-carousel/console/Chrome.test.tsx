/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Tabs, Tools } from "./Chrome";

jest.mock("@components/InAppLink", () => "a");

const view = document.createElement("header");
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

test("controller focus reaches Party after Create and Chat beside Search", () => {
    const select = jest.fn();
    const chat = jest.fn();
    act(() =>
        root.render(
            <>
                <Tabs
                    hints
                    tabs={["Games", "Galleries"]}
                    active="party"
                    select={select}
                />
                <Tools
                    search={jest.fn()}
                    chat={chat}
                    warm={jest.fn()}
                    enter={jest.fn()}
                />
            </>
        )
    );
    const row = Array.from(view.querySelectorAll("button"));
    expect(
        row.map((el) => el.getAttribute("aria-label") || el.textContent)
    ).toEqual([
        "Games",
        "Galleries",
        "Create",
        "Party",
        "Search",
        "Chat",
        "Jump In",
    ]);
    expect(view.querySelector('[aria-pressed="true"]')).toBe(row[3]);
    row[3].click();
    expect(select).toHaveBeenCalledWith("party");
    row[5].click();
    expect(chat).toHaveBeenCalledTimes(1);
    expect(row[5].hasAttribute("aria-describedby")).toBe(false);
});

test("a compact badge describes the full unread count and clears at zero", () => {
    const actions = {
        search: jest.fn(),
        chat: jest.fn(),
        warm: jest.fn(),
        enter: jest.fn(),
    };
    act(() => root.render(<Tools {...actions} unread={127} />));
    const chat = view.querySelector('[aria-label="Chat"]');
    expect(chat.querySelector(".unread").textContent).toBe("99+");
    expect(
        document.getElementById(chat.getAttribute("aria-describedby"))
            .textContent
    ).toBe("127 unread");
    act(() => root.render(<Tools {...actions} unread={0} />));
    expect(chat.querySelector(".unread")).toBeNull();
    expect(chat.hasAttribute("aria-describedby")).toBe(false);
});
