/** @jest-environment jsdom */
import { resetPadState } from "../../../games/runtime/src/pad";
import { moveFocus } from "../../../games/runtime/src/padMenu";
import {
    closeOncyberMenu,
    controllerPanelOpen,
    controllerPanelOrigin,
    controllerPanelShown,
    oncyberMenuOpen,
    oncyberMenuPage,
    openOncyberMenu,
    setControllerPanelOpen,
} from "./controllerStore";
import {
    askForMenu,
    chooseMainAction,
    claimPad,
    focusedDock,
    hasMore,
    noteWalking,
    focusDock,
    openMore,
    openOverlay,
    ownsPad,
    padBack,
    padJumps,
    padPress,
    padWalks,
    padWorld,
    pressMenuKey,
    pressedByPad,
    pressStart,
    setPadAround,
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
    closeOncyberMenu();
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

test("a game with just chat can hand over the pad and keep it there while typing", () => {
    document.body.innerHTML = `
        <section class="lobby-chat" data-chat-place="world">
            <button data-chat-toggle aria-expanded="false"></button>
            <input>
        </section>`;
    const chat = document.querySelector("section");
    const toggle = document.querySelector("button");
    toggle.style.visibility = "hidden";
    expect(focusDock()).toBe(false);
    toggle.style.visibility = "visible";
    expect(focusDock()).toBe(true);
    expect(document.activeElement).toBe(toggle);
    expect(padJumps()).toBe(false);
    toggle.setAttribute("aria-expanded", "true");
    chat.setAttribute("data-controller-panel", "");
    document.querySelector("input").focus();
    expect(focusedDock()).toBe(chat);
    expect(openOverlay()).toBe(chat);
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

test("Start opens the Oncyber menu once, and leaves whichever screen is up", () => {
    pressStart(document, 1000);
    pressStart(document, 1100); // the game's frame saw the same press
    expect(oncyberMenuPage()).toBe("menu");
    // The page under it, Home too, leaves the controller to the menu.
    expect(controllerPanelOpen()).toBe(true);
    openOncyberMenu("settings");
    pressStart(document, 2000);
    expect(oncyberMenuOpen()).toBe(false);
    // From the controller's settings, straight out: not back through the menu.
    setControllerPanelOpen(true, "menu");
    pressStart(document, 3000);
    expect(controllerPanelOpen()).toBe(false);
    pressMenuKey();
    expect(oncyberMenuOpen()).toBe(true);
    pressMenuKey();
    expect(oncyberMenuOpen()).toBe(false);
});

test("a frame may open the menu, and never close it", () => {
    const pulse = jest.fn(async () => {});
    const start = { pressed: false, value: 0 };
    const pad = {
        id: "Pad",
        index: 0,
        mapping: "standard",
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, i) =>
            i === 9 ? start : { pressed: false, value: 0 }
        ),
        vibrationActuator: { playEffect: pulse },
    };
    (navigator as any).getGamepads = () => [pad];
    try {
        // The menu's key, pressed in a game: a controller on the table
        // stays still.
        askForMenu(document, 10_000);
        expect(oncyberMenuOpen()).toBe(true);
        expect(pulse).not.toHaveBeenCalled();
        askForMenu(document, 20_000);
        expect(oncyberMenuOpen()).toBe(true);
        closeOncyberMenu();
        setControllerPanelOpen(true, "menu");
        askForMenu(document, 30_000);
        expect(controllerPanelShown()).toBe(true);
        setControllerPanelOpen(false);

        // Start closes the menu here, and the frame saw the same press.
        openOncyberMenu();
        start.pressed = true;
        pressStart(document, 40_000);
        expect(pulse).toHaveBeenCalledTimes(1);
        askForMenu(document, 40_020);
        expect(oncyberMenuOpen()).toBe(false);
        askForMenu(document, 50_000);
        expect(oncyberMenuOpen()).toBe(true);
    } finally {
        delete (navigator as any).getGamepads;
        resetPadState();
    }
});

test("framed chat can request Party but never dismiss or replace an active dialog", () => {
    const modal = document.body.appendChild(document.createElement("dialog"));
    modal.setAttribute("open", "");
    modal.getBoundingClientRect = () => ({ width: 80, height: 80 } as DOMRect);
    try {
        askForMenu(document, 70_000, "party");
        expect(oncyberMenuOpen()).toBe(false);
        modal.remove();
        askForMenu(document, 71_000, "party");
        expect(oncyberMenuPage()).toBe("party");
        askForMenu(document, 72_000);
        expect(oncyberMenuPage()).toBe("party");
        closeOncyberMenu();
        openOncyberMenu("settings");
        askForMenu(document, 73_000, "party");
        expect(oncyberMenuPage()).toBe("settings");
    } finally {
        closeOncyberMenu();
        modal.remove();
    }
});

test("in a frame, the page around it says when the controller is its own", () => {
    setPadAround({ walks: true, jumps: false });
    expect([padWalks(), padJumps()]).toEqual([true, false]);
    setPadAround({ walks: false, jumps: true });
    expect([padWalks(), padJumps()]).toEqual([false, false]);
    setPadAround({ walks: true, jumps: true });
    expect([padWalks(), padJumps()]).toEqual([true, true]);
});

test("one of the page's screens at a time", () => {
    openOncyberMenu("party");
    setControllerPanelOpen(true, "menu");
    expect(oncyberMenuOpen()).toBe(false);
    expect(controllerPanelOrigin()).toBe("menu");
    openOncyberMenu("settings");
    expect(controllerPanelShown()).toBe(false);
    expect(oncyberMenuPage()).toBe("settings");
    closeOncyberMenu();
    expect(controllerPanelOpen()).toBe(false);
});

test("a dialog that wants its own answer keeps the menu closed", () => {
    document.body.innerHTML = `<div role="dialog" aria-modal="true"></div>`;
    pressStart(document, 5000);
    pressMenuKey();
    expect(oncyberMenuOpen()).toBe(false);
    document.body.innerHTML = "";
    pressMenuKey();
    expect(oncyberMenuOpen()).toBe(true);
    closeOncyberMenu();
});

test("from the menu to More: the dock's own, or the world's where it has none", () => {
    expect(hasMore()).toBe(false);
    const click = jest.fn();
    document.body.innerHTML = `<button data-dock-action="more"></button>`;
    const more = document.querySelector("button")!;
    more.addEventListener("click", click);
    expect(hasMore()).toBe(true);
    openMore();
    expect(click).toHaveBeenCalledTimes(1);
    // Open already, under the menu: it stays.
    more.setAttribute("aria-expanded", "true");
    openMore();
    expect(click).toHaveBeenCalledTimes(1);
    document.body.innerHTML = "";
    const menu = jest.fn();
    const leave = claimPad({ menu });
    expect(hasMore()).toBe(true);
    openMore();
    expect(menu).toHaveBeenCalledTimes(1);
    leave();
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
