/** @jest-environment jsdom */
import { act, useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import Create from "./Create";

jest.mock("@features/games/gamesPreview");
jest.mock("@features/world-builder/Viewport", () => () => null);

const onTemplates = jest.fn();
const onPreview = jest.fn();
const onMessage = jest.fn();
const onGameFocus = jest.fn();
const writeText = jest.fn();
const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;

function Screen() {
    const [cover, setCover] = useState<string>();
    const preview = useCallback((next: string) => {
        setCover(next);
        onPreview(next);
    }, []);
    const [step, setStep] = useState<"create" | "game" | "brief" | "cloud">(
        "create"
    );
    return (
        <Create
            step={step}
            initialCover={cover}
            onPreview={preview}
            onGameFocus={onGameFocus}
            onStep={(target) => {
                if (target === "Templates" || target === "Hangouts")
                    onTemplates(target);
                else if (
                    target === "game" ||
                    target === "brief" ||
                    target === "cloud" ||
                    target === "create"
                )
                    setStep(target);
                else if (target === "back")
                    setStep(
                        step === "brief" || step === "cloud" ? "game" : "create"
                    );
            }}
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
    expect(
        Array.from(view.querySelectorAll(".choice"), (el) =>
            el.getAttribute("aria-label")
        )
    ).toEqual(["Game", "Hangout", "Gallery"]);
    expect(button("Hangout").textContent).toContain("Meet friends");
    expect(button("Gallery").textContent).toContain("Show art");
    act(() => button("Hangout").focus());
    expect(onPreview).toHaveBeenLastCalledWith(
        expect.stringContaining("/loft-")
    );
    act(() => button("Gallery").focus());
    expect(onPreview).toHaveBeenLastCalledWith(
        expect.stringContaining("/white-cube-")
    );
    await click("Hangout");
    expect(onTemplates).toHaveBeenLastCalledWith("Hangouts");
    await click("Gallery");
    expect(onTemplates).toHaveBeenLastCalledWith("Templates");
    expect(view.querySelector('[href="/studio"]')).toBeTruthy();
    expect(view.querySelector('[href="/games/mine"]')).toBeTruthy();
    jest.mocked(gamesPreviewEnabled).mockReturnValue(false);
    act(() => root.render(<Screen />));
    expect(button("Game")).toBeUndefined();
    expect(button("Hangout")).toBeDefined();
    expect(view.querySelector('[href="/games/mine"]')).toBeNull();
    expect(button("Gallery")).toBeDefined();
});

test("Game pairs the jumping avatar tile with the room and clears its pose on exit", async () => {
    expect(button("Game").querySelector("img").src).toContain(
        "/game-jump.webp"
    );
    expect(onPreview).toHaveBeenLastCalledWith("/console-home/game-stage.webp");
    expect(onGameFocus).toHaveBeenLastCalledWith(true);
    act(() => button("Gallery").focus());
    expect(onGameFocus).toHaveBeenLastCalledWith(false);
    act(() => button("Game").focus());
    expect(onGameFocus).toHaveBeenLastCalledWith(true);
    await click("Game");
    expect(onGameFocus).toHaveBeenLastCalledWith(false);
});

test("returning from a template pick restores focus to the matching choice", () => {
    act(() =>
        root.render(
            <Create
                step="create"
                initialCover="/landing-build/gallery-previews/loft-gpt-1280.webp"
                onStep={jest.fn()}
                onPreview={onPreview}
                onMessage={onMessage}
            />
        )
    );
    expect(document.activeElement).toBe(button("Hangout"));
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

test("offers Cloud Game Maker alongside the prompt only when available", async () => {
    const previous = process.env.NEXT_PUBLIC_GAME_MAKER_HREF;
    try {
        process.env.NEXT_PUBLIC_GAME_MAKER_HREF = "/create/world";
        await click("Game");
        // Game and Local share artwork. A fresh visit starts on Cloud.
        expect(document.activeElement).toBe(button("Cloud"));
        expect(button("Cloud").textContent).toContain("Edit a sample");
        expect(button("Local").textContent).toContain("Copy a prompt");
        expect(view.querySelector(".intro").textContent).toContain(
            "Full editor"
        );
        expect(button("Cloud").querySelector("i")).toBeTruthy();
        expect(button("Local").querySelector("i")).toBeTruthy();
        expect(view.querySelector("a.choice")).toBeNull();
        await click("Cloud");
        expect(view.querySelector('section[aria-label="Cloud"]')).toBeTruthy();
        expect(view.querySelector("textarea")).toBeTruthy();
        expect(
            view.querySelector('a[href="/create/world"]').hasAttribute("target")
        ).toBe(false);
        await click("Make it night");
        expect(button("Make it sunset")).toBeTruthy();
        await click("Undo");
        await click("Back to Make a game");
        expect(document.activeElement).toBe(button("Cloud"));
        expect(button("Copy prompt")).toBeUndefined();
        await click("Local");
        expect(button("Copy prompt")).toBeDefined();
        await click("Make a game");
        expect(document.activeElement).toBe(button("Local"));
        await click("Create");
        delete process.env.NEXT_PUBLIC_GAME_MAKER_HREF;
        await click("Game");
        expect(button("Cloud")).toBeUndefined();
        expect(button("Copy prompt")).toBeDefined();
    } finally {
        if (previous == null) delete process.env.NEXT_PUBLIC_GAME_MAKER_HREF;
        else process.env.NEXT_PUBLIC_GAME_MAKER_HREF = previous;
    }
});
