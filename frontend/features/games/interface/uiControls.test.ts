/** @jest-environment jsdom */
import { resetPadState } from "../../../../games/runtime/src/pad";
import {
    bindUiControls,
    takeUiControl,
    type UiControls,
} from "../../../../games/runtime/src/uiControls";

const input = {
    restart: { keyboard: ["KeyE"], gamepad: "button-x" },
    leave: { keyboard: ["KeyB"], gamepad: "button-b" },
};
let controls: UiControls;
const clicks: string[] = [];
const button = (id: string) => document.getElementById(id) as HTMLButtonElement;

beforeEach(() => {
    resetPadState();
    clicks.length = 0;
    document.body.innerHTML = `
        <button id="door" data-control="restart">Open</button>
        <button id="again" data-control="restart" hidden>Try again</button>`;
    document.body.onclick = (event) =>
        clicks.push((event.target as HTMLElement).id);
    controls = bindUiControls({ input });
});
afterEach(() => controls.dispose());

test("the action's key presses the button on top, once, and not when hidden", () => {
    expect(takeUiControl("restart", 1)).toBe(true);
    expect(clicks).toEqual(["door"]);
    button("again").hidden = false;
    expect(takeUiControl("restart", 1)).toBe(true);
    expect(clicks).toEqual(["door", "again"]);
    // Letting go is the game's to hear, and other actions are untouched.
    expect(takeUiControl("restart", 0)).toBe(false);
    expect(takeUiControl("leave", 1)).toBe(false);
});

test("a disabled button leaves the press to the game", () => {
    button("door").disabled = true;
    expect(takeUiControl("restart", 1)).toBe(false);
    expect(clicks).toEqual([]);
});

test("buttons wear their key, also the ones made later", async () => {
    expect(button("door").querySelector("kbd")?.textContent).toBe("E");
    expect(button("door").getAttribute("aria-keyshortcuts")).toBe("E");
    const late = document.createElement("button");
    late.dataset.control = "leave";
    document.body.append(late);
    await new Promise((resolve) => setTimeout(resolve));
    expect(late.querySelector("kbd")?.textContent).toBe("B");
});

test("a finger sees no key, a key brings it back", () => {
    const cap = button("door").querySelector("kbd")!;
    const finger = new Event("pointerdown") as any;
    finger.pointerType = "touch";
    window.dispatchEvent(finger);
    expect(cap.hidden).toBe(true);
    window.dispatchEvent(new Event("keydown"));
    expect(cap.hidden).toBe(false);
});

test("nothing is taken once it is let go", () => {
    controls.dispose();
    expect(takeUiControl("restart", 1)).toBe(false);
});
