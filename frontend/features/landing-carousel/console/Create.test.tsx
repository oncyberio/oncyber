/** @jest-environment jsdom */
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import Create from "./Create";

jest.mock("@features/games/gamesPreview");

const onGallery = jest.fn();
const onMessage = jest.fn();
const writeText = jest.fn();
const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;

function Screen() {
    const [game, setGame] = useState(false);
    return (
        <Create
            game={game}
            onGameChange={setGame}
            onGallery={onGallery}
            onMessage={onMessage}
        />
    );
}

function button(label: string) {
    const panel = view.querySelector("dialog[open]") ?? view;
    return Array.from(panel.querySelectorAll("button")).find(
        (el) =>
            (el.getAttribute("aria-label") || el.textContent.trim()) === label
    );
}

async function click(label: string) {
    await act(async () => button(label).click());
}

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
    Object.defineProperty(navigator, "clipboard", { value: { writeText } });
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
});
beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(gamesPreviewEnabled).mockReturnValue(true);
    root = createRoot(view);
    act(() => root.render(<Screen />));
});
afterEach(() => act(() => root.unmount()));
afterAll(() => view.remove());

test("opens the catalog in place and keeps Studio and My games accessible", async () => {
    await click("Gallery");
    expect(onGallery).toHaveBeenCalledTimes(1);
    expect(view.querySelector('[href="/studio"]')).toBeTruthy();
    expect(view.querySelector('[href="/games/mine"]')).toBeTruthy();
    jest.mocked(gamesPreviewEnabled).mockReturnValue(false);
    act(() => root.render(<Screen />));
    expect(button("Game")).toBeUndefined();
    expect(view.querySelector('[href="/games/mine"]')).toBeNull();
    expect(button("Gallery")).toBeDefined();
});

test("copies the selected brief and never deselects the last control", async () => {
    await click("Game");
    await click("Existing game");
    await click("Shared world");
    await click("Controller");
    await click("Desktop");
    expect(button("Desktop").getAttribute("aria-pressed")).toBe("true");
    await click("Mobile");
    await click("Desktop");
    await click("Preview prompt");
    const dialog = view.querySelector("dialog");
    expect(dialog.open).toBe(true);
    const content = dialog.querySelector("textarea").value;
    expect(content).toContain(`${window.location.origin}/games/llms.txt`);
    expect(content).toContain("Keep my working game intact");
    expect(content).toContain("a shared world");
    expect(content).toContain("Mobile");
    expect(content).not.toMatch(/Desktop|Controller/);
    await click("Copy prompt");
    expect(writeText).toHaveBeenCalledWith(content);
    expect(dialog.open).toBe(false);
    expect(onMessage).toHaveBeenLastCalledWith("Prompt copied");
    await click("Create");
    expect(button("Gallery")).toBeDefined();
});

test("offers the prompt for manual copying and lets Escape dismiss it", async () => {
    writeText.mockRejectedValueOnce(new Error("Clipboard blocked"));
    await click("Game");
    await click("Lantern Tag");
    await click("Solo");
    await click("Copy prompt");
    const dialog = view.querySelector("dialog");
    const prompt = dialog.querySelector("textarea");
    expect(dialog.open).toBe(true);
    expect(prompt.value).toContain("Lantern Tag starter");
    expect(prompt.value).toContain("single player");
    expect(prompt.value.slice(prompt.selectionStart, prompt.selectionEnd)).toBe(
        prompt.value
    );
    act(() => {
        prompt.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
    });
    expect(dialog.open).toBe(false);
    expect(button("Solo").getAttribute("aria-pressed")).toBe("true");
    expect(onMessage).not.toHaveBeenCalled();
});
