/** @jest-environment jsdom */
import { moveFocus } from "../../../games/runtime/src/padMenu";
import { controllerPanelOpen, setControllerPanelOpen } from "./controllerStore";
import {
    chooseMainAction,
    claimPad,
    focusedDock,
    noteWalking,
    focusDock,
    openOverlay,
    ownsPad,
    padBack,
    padJumps,
    padPress,
    padWalks,
    padWorld,
    pressedByPad,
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

test("a control only a visitor may press knows a press from the controller", () => {
    document.body.innerHTML = `<button id="price">Pay</button>`;
    const price = document.getElementById("price");
    const seen: boolean[] = [];
    price.addEventListener("click", (event) =>
        seen.push(event.isTrusted || pressedByPad())
    );
    price.click();
    padPress(price);
    expect(seen).toEqual([false, true]);
    expect(pressedByPad()).toBe(false);
});

describe("a checkout with a controller", () => {
    let pay: HTMLButtonElement, title: HTMLElement, close: HTMLElement;
    const paid = jest.fn(),
        closed = jest.fn();
    const panel = () => document.querySelector("dialog");
    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = `<dialog open tabindex="-1">
            <button id="close"></button>
            <h2 tabindex="-1">Lemonade</h2>
            <button id="pay" data-main-action>Continue</button>
        </dialog>`;
        pay = document.querySelector("#pay");
        title = document.querySelector("h2");
        close = document.querySelector("#close");
        pay.addEventListener("click", paid);
        close.addEventListener("click", closed);
        title.focus();
    });

    test("opens on its main button, and one press presses it", () => {
        chooseMainAction(panel(), 1000);
        expect(document.activeElement).toBe(pay);
        padPress(pay, 1400);
        expect(paid).toHaveBeenCalledTimes(1);
    });

    test("a press meant for the world, or for the step before, never pays", () => {
        chooseMainAction(panel(), 1000);
        // Somebody hammering the jump as the sheet opens.
        for (const now of [1100, 1300, 1550, 1800]) padPress(pay, now);
        expect(paid).not.toHaveBeenCalled();
        padPress(pay, 2200);
        expect(paid).toHaveBeenCalledTimes(1);
        // The same button, saying something new.
        pay.textContent = "Pay 2¢";
        chooseMainAction(panel(), 3000);
        padPress(pay, 3200);
        expect(paid).toHaveBeenCalledTimes(1);
        padPress(pay, 3600);
        expect(paid).toHaveBeenCalledTimes(2);
    });

    test("waits while the button is at work, and is chosen again after", () => {
        chooseMainAction(panel(), 1000);
        pay.disabled = true;
        title.focus();
        chooseMainAction(panel(), 2000);
        expect(document.activeElement).toBe(title);
        padPress(title, 2500);
        expect(paid).not.toHaveBeenCalled();
        pay.disabled = false;
        chooseMainAction(panel(), 3000);
        expect(document.activeElement).toBe(pay);
        padPress(pay, 3100);
        expect(paid).not.toHaveBeenCalled();
    });

    test("stays where the visitor went, and presses that", () => {
        chooseMainAction(panel(), 1000);
        close.focus();
        chooseMainAction(panel(), 1010);
        expect(document.activeElement).toBe(close);
        padPress(close, 1020);
        expect(closed).toHaveBeenCalledTimes(1);
    });

    test("a sheet opened with the mouse: the first press only chooses", () => {
        padPress(title, 1000);
        expect(document.activeElement).toBe(pay);
        expect(paid).not.toHaveBeenCalled();
        padPress(pay, 1500);
        expect(paid).toHaveBeenCalledTimes(1);
    });
});

test("B closes a dialog the way Escape does, once and only when it lets go", () => {
    document.body.innerHTML = `<dialog open><button></button></dialog>`;
    const dialog = document.querySelector("dialog");
    dialog.close = jest.fn();
    document.querySelector("button").focus();
    padBack();
    expect(dialog.close).toHaveBeenCalledTimes(1);
    const cancel = jest.fn((event: Event) => event.preventDefault());
    dialog.addEventListener("cancel", cancel);
    padBack();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(dialog.close).toHaveBeenCalledTimes(1);
    // A menu inside it that takes Escape keeps the dialog open.
    const menu = (event: Event) => event.preventDefault();
    document.querySelector("button").addEventListener("keydown", menu);
    padBack();
    expect(cancel).toHaveBeenCalledTimes(1);
    // A panel that is no dialog hears Escape only.
    document.body.innerHTML = `<div role="dialog"><button></button></div>`;
    const escape = jest.fn();
    document.body.addEventListener("keydown", escape, { once: true });
    padBack();
    expect(escape).toHaveBeenCalledTimes(1);
});
