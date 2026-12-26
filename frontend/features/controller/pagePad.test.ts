/** @jest-environment jsdom */
import { moveFocus } from "../../../games/runtime/src/padMenu";
import { controllerPanelOpen, setControllerPanelOpen } from "./controllerStore";
import {
    claimPad,
    focusedDock,
    noteWalking,
    focusDock,
    openOverlay,
    ownsPad,
    padJumps,
    padWalks,
    padWorld,
    pressStart,
    wrapFocus,
} from "./pagePad";

beforeEach(() => {
    // jsdom lays nothing out: every element is a visible 10 px box.
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 10,
        height: 10,
    } as DOMRect);
});
afterEach(() => {
    jest.restoreAllMocks();
    document.body.innerHTML = "";
    setControllerPanelOpen(false);
});

test("walking stops under a panel, and A stops jumping on the dock", () => {
    document.body.innerHTML = `<div class="lobby-dock"><button data-dock-action="more">More</button></div>`;
    expect(padWalks()).toBe(true);
    expect(padJumps()).toBe(true);
    focusDock();
    expect(focusedDock()).not.toBeNull();
    expect(padWalks()).toBe(true);
    expect(padJumps()).toBe(false);
    document.body.insertAdjacentHTML("beforeend", `<div role="dialog"></div>`);
    expect(openOverlay()?.getAttribute("role")).toBe("dialog");
    expect(padWalks()).toBe(false);
});

test.each(["data-console-input", "data-player-setup"])(
    "leaves navigation to %s until it hands over to the lobby",
    (marker) => {
        document.body.innerHTML = `<div ${marker}></div>`;
        expect(ownsPad()).toBe(false);
        document.body.firstElementChild.removeAttribute(marker);
        expect(ownsPad()).toBe(true);
    }
);

test("a page under the world it opened leaves the controller to it", () => {
    document.body.innerHTML = `<iframe data-pad-frame="on"></iframe>`;
    expect(ownsPad()).toBe(false);
});

test("Start opens More once, or the Controller panel where there is none", () => {
    const click = jest.fn();
    document.body.innerHTML = `<button data-dock-action="more"></button>`;
    document.querySelector("button")!.addEventListener("click", click);
    pressStart(document, 1000);
    pressStart(document, 1100); // the game's frame saw the same press
    expect(click).toHaveBeenCalledTimes(1);
    document.body.innerHTML = "";
    pressStart(document, 2000);
    expect(controllerPanelOpen()).toBe(true);
    pressStart(document, 3000);
    expect(controllerPanelOpen()).toBe(false);
});

test("the last world to claim the controller has it until it leaves", () => {
    const lobby = claimPad();
    const game = claimPad({ game: true });
    expect(padWorld()?.game).toBe(true);
    game();
    expect(padWorld()?.game).toBeUndefined();
    lobby();
    expect(padWorld()).toBeUndefined();
    // A space claims it just by being walked in.
    noteWalking();
    expect(padWorld()).toBeDefined();
    noteWalking(-5000);
    expect(padWorld()).toBeUndefined();
});

test("the menu goes round, and its big piece leads to the list beside it", () => {
    document.body.innerHTML = `<div id="menu" data-pad-wrap>
        <button id="big" data-pad-lead data-box="0,0,200">Controller</button>
        <button id="one" data-box="210,0,40">Settings</button>
        <button id="two" data-box="210,80,40">Map</button>
        <button id="end" data-box="210,160,40">Copy link</button>
        <button id="end2" data-box="300,160,40">Credits</button>
    </div>`;
    (Element.prototype.getBoundingClientRect as jest.Mock).mockImplementation(
        function (this: HTMLElement) {
            const [left, top, height] = (this.dataset.box ?? "0,0,200")
                .split(",")
                .map(Number);
            const box = { left, top, width: 80, height, x: left, y: top };
            return { ...box, right: left + 80, bottom: top + height };
        }
    );
    const menu = document.getElementById("menu");
    const at = () => document.activeElement.id;
    document.getElementById("big").focus();
    moveFocus(menu, "right");
    expect(at()).toBe("one");
    moveFocus(menu, "left");
    expect(at()).toBe("big");
    moveFocus(menu, "down");
    expect(at()).toBe("one");
    expect(wrapFocus(menu, "up")).toBe(true);
    expect(at()).toBe("end");
    expect(wrapFocus(menu, "down")).toBe(true);
    expect(at()).toBe("big");
    expect(wrapFocus(menu, "left")).toBe(false);
});
