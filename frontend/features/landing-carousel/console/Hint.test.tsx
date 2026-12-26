/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { PAD_BUTTONS } from "../../../../games/runtime/src/devices";
import Hint, { HintProvider, type HintDevice } from "./Hint";
import { shortcuts } from "./shortcuts";

const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.append(view);
});
beforeEach(() => {
    root = createRoot(view);
});
afterEach(() => act(() => root.unmount()));

function show(device: HintDevice) {
    act(() =>
        root.render(
            <HintProvider value={device}>
                <Hint name="select" />
                <Hint name="sections" />
                <Hint name="sections" part={1} />
                <Hint name="party" />
            </HintProvider>
        )
    );
    return Array.from(
        view.querySelectorAll("kbd"),
        (hint) =>
            hint.querySelector("svg")?.getAttribute("aria-label") ??
            hint.textContent
    );
}

test("follows the device in use, from one to the next", () => {
    expect(show({})).toEqual(["↵", "Q", "E", "P"]);
    expect(show({ controller: "xbox" })).toEqual(["A", "LB", "RB", "View"]);
    expect(show({ controller: "playstation" })).toEqual([
        "Cross",
        "L1",
        "R1",
        "Create",
    ]);
    expect(show({ keyboard: true })).toEqual(["↵", "Q", "E", "P"]);
});

test("is in the page's first HTML, and marked so that touch screens leave it out", () => {
    expect(renderToStaticMarkup(<Hint name="details" />)).toContain(">I</kbd>");
    show({});
    // Without a device in use the stylesheet decides by the screen.
    expect(view.querySelector("kbd").hasAttribute("data-device")).toBe(false);
    show({ keyboard: true });
    expect(view.querySelector("kbd").dataset.device).toBe("keyboard");
    const rules = Array.from(document.styleSheets).flatMap((sheet) =>
        Array.from(sheet.cssRules, (rule) => rule.cssText)
    );
    const touch = rules.filter((rule) =>
        /any-hover:\s*none.*any-pointer:\s*coarse/.test(rule)
    );
    expect(touch.join()).toMatch(/:not\(\[data-device\]\)[^}]*display:\s*none/);
});

test("names real buttons, and never two actions on one button or key", () => {
    const { browse, save, ...rest } = shortcuts;
    expect(browse.buttons).toEqual(["Left stick"]);
    for (const { buttons } of [save, ...Object.values(rest)])
        for (const button of buttons) expect(PAD_BUTTONS).toContain(button);
    // Save shares its button with Search: it works inside Details alone.
    const taken = Object.values(rest).flatMap(({ buttons }) => buttons);
    expect(new Set(taken).size).toBe(taken.length);
    const keys = Object.values(rest).flatMap(({ key }) => key.split(" / "));
    expect(new Set([...keys, save.key]).size).toBe(keys.length + 1);
});
