import assert from "node:assert/strict";
import test from "node:test";
import {
    SAFE_AREA_VIEWPORTS,
    describeSafeArea,
    onScreen,
    safeAreaHarness,
    underNotch,
} from "./safe-area.mjs";

test("the safe area reserves the dock with More, with Credits inside the menu", () => {
    const page = safeAreaHarness("walk");
    assert.match(page, /data-game-overlay="dock".*&middot;&middot;&middot;/);
    assert.doesNotMatch(page, /data-game-overlay="credits"/);
});

test("its pictures are what a visitor sees: the page hands over the clips", () => {
    // Without them the avatars on the pictures stand with their arms out.
    const page = safeAreaHarness("walk");
    assert.match(page, /avatarUrl: "", motion: true/);
    assert.match(page, /lobbyMotion\(event, frame\)/);
});

test("a phone on its side has a notch, and what lies under it is named", () => {
    const side = SAFE_AREA_VIEWPORTS.find((v) => v.name === "phone-landscape");
    assert.ok(side.device.left > 40 && side.device.right > 40);
    const { device, width, height } = side;
    const hud = [
        { id: "card", x: 12, y: 100, width: 120, height: 40 },
        { id: "score", x: 370, y: 100, width: 100, height: 40 },
        { id: "leave", x: 744, y: 100, width: 88, height: 40 },
    ];
    assert.deepEqual(underNotch(hud, device, width, height), [
        { id: "card", edge: "left", by: 47 },
        { id: "leave", edge: "right", by: 47 },
    ]);
    // A desktop and an upright phone have none to speak of here.
    assert.deepEqual(underNotch(hud, undefined, width, height), []);
});

/** An element as far as `onScreen` asks about one. */
function element(tag, { id = "", name = "", text = "", ...box } = {}) {
    const { x = 10, y = 10, width = 80, height = 20, shown = true } = box;
    return {
        id,
        tagName: tag.toUpperCase(),
        childNodes: text ? [{ nodeType: 3, textContent: text }] : [],
        getAttribute: (key) => (key === "class" ? name : null),
        matches: (selector) => selector.split(", ").includes(tag),
        closest: (selector) => (selector.split(", ").includes(tag) ? {} : null),
        checkVisibility: () => shown,
        getBoundingClientRect: () => ({
            left: x,
            top: y,
            right: x + width,
            bottom: y + height,
            width,
            height,
        }),
    };
}
const look = (...elements) =>
    onScreen(
        { querySelectorAll: () => elements },
        { width: 1280, height: 720 }
    );

test("a game with nothing on the screen has no HUD to report", () => {
    assert.deepEqual(
        look(
            element("canvas"),
            element("div", { id: "ui" }),
            element("div", { name: "hud", text: "\n    " }),
            element("style", { text: ".hud { top: 0 }" }),
            // Words for a screen reader, a hidden card, one off the screen.
            element("p", { text: "3 left", width: 1, height: 1 }),
            element("p", { text: "Paused", shown: false }),
            element("button", { text: "Play", x: 1300 })
        ),
        []
    );
    const viewport = {
        name: "desktop",
        width: 1280,
        height: 720,
        insets: { top: 64, right: 0, bottom: 60, left: 0 },
        overlaps: [],
    };
    const [none, one] = describeSafeArea({
        status: "passed",
        viewports: [
            { ...viewport, hud: [] },
            { ...viewport, hud: [{ id: "score" }] },
        ],
    });
    assert.match(none, /no HUD boxes \(one drawn on the canvas has to be/);
    assert.match(one, /1 HUD boxes, 0 under an overlay/);
});

test("a HUD nobody marked is named, once", () => {
    assert.deepEqual(
        look(
            element("div", { id: "score", text: "Score 3" }),
            element("span", { name: "time warning", text: "1:20" }),
            element("span", { name: "time", text: "1:19" }),
            element("button"),
            element("img", { name: "map" })
        ),
        ["#score", ".time", "button", ".map"]
    );
});
