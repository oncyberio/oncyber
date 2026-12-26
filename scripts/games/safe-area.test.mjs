import assert from "node:assert/strict";
import test from "node:test";
import {
    SAFE_AREA_VIEWPORTS,
    safeAreaHarness,
    underNotch,
} from "./safe-area.mjs";

test("the safe area reserves the dock with More, with Credits inside the menu", () => {
    const page = safeAreaHarness("walk");
    assert.match(page, /data-game-overlay="dock".*&middot;&middot;&middot;/);
    assert.doesNotMatch(page, /data-game-overlay="credits"/);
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
