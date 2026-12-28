import test from "node:test";
import assert from "node:assert/strict";
import { touchPad, stickMotion } from "../src/mobilePad.ts";
import { mobileStyle } from "../src/mobileStyle.ts";
import { padPicture } from "../src/padPicture.ts";
import { mobileBindings } from "../src/mobileInput.ts";
import { setPadLayout } from "../src/padLayout.ts";

const input = {
    up: { gamepad: ["left-stick-up", "dpad-up"] },
    left: { gamepad: "left-stick-left" },
    run: { gamepad: "right-trigger", label: "Sprint" },
    jump: { gamepad: "button-a", group: "court" },
    pass: { gamepad: "button-a", group: "attack" },
    intercept: { gamepad: "button-a", group: "defence" },
    camera: { gamepad: "right-stick-x" },
    exit: { gamepad: "button-select", hold: 1000 },
};
const layout = (group) => mobileBindings(input, group, { sprint: "run" });
test("controller settings keep the hardware buttons independently of touch", () => {
    const diagram = padPicture("playstation");
    for (const key of ["left-trigger", "left-bumper", "dpad-up", "dpad-left"])
        assert.ok(diagram.includes(`data-pad-button="${key}"`));
    assert.ok(!mobileStyle.includes("data:image/svg+xml"));
});
test("a physical D-pad action can have a separate visible touch shortcut", () => {
    const options = { shortcuts: { court: { "left-bumper": "call" } } };
    const buttons = mobileBindings(
        { ...input, call: { gamepad: "dpad-right" } },
        "court",
        options
    );
    const pad = touchPad(() => {});
    pad.down(1, "left", 0, -0.8);
    pad.down(2, "left-bumper");
    const values = buttons.values(pad.snapshot());
    assert.ok(values.up > 0);
    assert.equal(values.call, 1);
});
test("player detail takes the safe top right only on touch landscape", () => {
    const rule = mobileStyle.match(
        /@media \(pointer:coarse\) and \(orientation:landscape\)\s*\{\s*\[data-hud\]\[data-oncyber-hud="player"\]\s*\{([^}]+)\}/
    )?.[1];
    assert.ok(rule);
    assert.match(rule, /top:.*--oncyber-safe-top/);
    assert.match(rule, /right:.*--oncyber-safe-right/);
    assert.match(rule, /left:auto/);
    assert.match(rule, /bottom:auto/);
});
test("the landscape diamond clears the shoulders without moving the shoulder row", () => {
    const landscape = mobileStyle
        .split("@media (orientation:landscape){")[1]
        .split("@media (orientation:portrait)")[0];
    assert.match(landscape, /--face-right:.*--right\) - .*--safe-right/);
    assert.match(landscape, /--face-axis:.*--bar.*--axis\) - .*--top/);
    assert.match(landscape, /--top\) - 22px - 32px - var\(--reach\)/);
    assert.doesNotMatch(landscape, /--(?:axis|right|orbit|top):/);
    const face = mobileStyle.match(/\[data-key="face"\]\s*\{([^}]+)\}/)?.[1];
    assert.match(face, /bottom:.*--face-axis.*--oy.*--orbit/);
    assert.match(face, /right:.*--face-right.*--ox.*--orbit/);
});
test("both sticks accept touches beyond the glass without changing their axis range", () => {
    const grip = mobileStyle.match(
        /\[data-pad-key="left"\]:after\s*\{([^}]+)\}/
    )?.[1];
    assert.match(grip, /inset:clamp\(-\d+px,-\d+%,-\d+px\)/);
    assert.match(grip, /border-radius:inherit/);
    assert.match(grip, /pointer-events:auto/);
    const right = mobileStyle.match(
        /\[data-pad-key="right"\]:before\s*\{([^}]+)\}/
    )?.[1];
    assert.match(right, /inset:14%/);
    assert.match(
        mobileStyle,
        /\[data-key="stick"\]\{\s*width:var\(--base\);height:var\(--base\)/
    );
    assert.match(
        mobileStyle,
        /left:calc\(max\(24px,var\(--safe-left\) \+ 8px\)/
    );
});
test("a menu action omitted from touch leaves the same physical binding intact", () => {
    const opts = {
        omit: { court: ["exit", "jump"] },
        shortcuts: { court: { "button-x": "exit" } },
    };
    const mobile = mobileBindings(input, "court", opts);
    for (const key of ["button-select", "button-a", "button-x"])
        assert(!mobile.layout.buttons.has(key));
    assert.equal(layout("court").layout.buttons.get("button-a").action, "jump");
    assert.equal(
        layout("attack").layout.buttons.get("button-select").action,
        "exit"
    );
});
test("a skippable film exposes only cross and does not relabel setup", () => {
    const opts = {
        isolated: ["skip"],
        labels: { "skip.jump": "Skip", jump: "Set up" },
        shortcuts: { skip: { "button-a": "jump" } },
    };
    const skip = mobileBindings(input, "skip", opts);
    assert.deepEqual([...skip.layout.buttons.keys()], ["button-a"]);
    assert.equal(skip.layout.buttons.get("button-a").label, "Skip");
    assert.equal(
        mobileBindings(input, "court", opts).layout.buttons.get("button-a")
            .label,
        "Set up"
    );
});
test("a small movement jogs, the outer ring sprints and the two thresholds do not chatter", () => {
    let values;
    const bindings = layout("attack");
    const pad = touchPad(
        (sample) => (values = bindings.values(sample)),
        bindings.layout.sprint
    );
    pad.down(23, "left", 0, -0.32);
    assert(values.up > 0 && values.up < 1);
    assert.equal(values.run, 0);
    pad.move(23, 0, -0.76);
    assert.equal(values.up, 1);
    assert.equal(values.run, 0);
    pad.move(23, 0, -0.919);
    assert.equal(values.run, 0);
    assert.equal(values.up, 1);
    pad.move(23, 0, -0.92);
    assert.equal(values.run, 1);
    assert.equal(values.up, 1);
    pad.move(23, 0, -0.8);
    assert.equal(values.run, 1);
    pad.move(23, 0, -0.799);
    assert.equal(values.run, 0);
    pad.up(23);
    assert.equal(values.up, 0);
});
test("two sticks plus pass, independent trigger and multiple fingers on one button", () => {
    const bindings = layout("attack");
    const pad = touchPad(() => {}, bindings.layout.sprint);
    const values = () => bindings.values(pad.snapshot());
    pad.down(1, "right", 1, 0);
    assert.equal(values().run, 0);
    pad.down(2, "left", -0.64, -0.64);
    assert.equal(values().run, 0);
    pad.move(2, -0.7, -0.7);
    assert.equal(values().run, 1);
    // readGamepad rounds each directed action to three decimal places.
    assert.deepEqual([values().left, values().up], [0.707, 0.707]);
    assert.equal(pad.down(3, "left", 0.1, 0), undefined);
    pad.down(4, "right-trigger");
    pad.down(5, "button-a");
    pad.down(6, "button-a");
    pad.up(5);
    pad.up(2);
    assert.equal(values().pass, 1);
    assert.equal(values().camera, 1);
    assert.equal(values().run, 1);
    pad.up(4);
    assert.equal(values().run, 0);
    pad.clear();
    assert.ok(Object.values(values()).every((value) => value === 0));
});
test("court, attack and defence share one button with separate actions", () => {
    for (const [mode, action] of [
        ["court", "jump"],
        ["attack", "pass"],
        ["defence", "intercept"],
    ]) {
        const bindings = layout(mode);
        const pad = touchPad(() => {});
        pad.down(7, "button-a");
        assert.deepEqual(
            Object.entries(bindings.values(pad.snapshot())).filter(
                ([, v]) => v
            ),
            [[action, 1]]
        );
        assert.equal(bindings.layout.buttons.get("button-select").hold, 1000);
    }
});
test("a new layout moves both sprint and the ring, and the D-pad still moves", () => {
    try {
        setPadLayout({
            "": {
                "right-trigger": "right-bumper",
                "right-bumper": "right-trigger",
            },
        });
        const bindings = layout("attack");
        assert.equal(bindings.layout.sprint, "right-bumper");
        const pad = touchPad(() => {}, bindings.layout.sprint);
        pad.down(1, "left", 0, -1);
        assert.equal(pad.snapshot().buttons[5], 1);
        assert.equal(pad.snapshot().buttons[7], 0);
        pad.up(1);
        pad.down(2, "dpad-left");
        assert.equal(bindings.values(pad.snapshot()).left, 1);
    } finally {
        setPadLayout({});
    }
});
test("motion is finite, fingers outside a stick do not drag it, and sprint is opt-in", () => {
    const pad = touchPad(() => {});
    assert.equal(pad.move(99, 1, 1), undefined);
    assert.equal(pad.down(1, "left", NaN, 1), undefined);
    assert.equal(pad.down(3, "left", -2, -2).running, false);
    assert.equal(stickMotion(0, Infinity, true, false).y, 0);
    assert.ok(pad.snapshot().buttons.every((v) => !v));
});
