import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cleanControls, controlsOf } from "../src/controls.ts";

const starter = JSON.parse(
    await readFile(
        new URL("../../empty-space/game.json", import.meta.url),
        "utf8"
    )
).runtime.input;

test("actions with one label are one row, and a stick is one thing", () => {
    const [everywhere, ...rest] = controlsOf(starter);
    assert.equal(rest.length, 0);
    assert.equal(everywhere.id, "");
    const row = (label) => everywhere.rows.find((one) => one.label === label);
    assert.deepEqual(row("Walk"), {
        label: "Walk",
        actions: ["up", "down", "left", "right"],
        keys: ["KeyW", "ArrowUp", "KeyS", "ArrowDown", "KeyA", "KeyD"],
        buttons: ["left-stick"],
        touch: "stick",
    });
    assert.deepEqual(row("Look around").buttons, ["right-stick"]);
    assert.equal(row("Look around").touch, "drag");
    // A press on the stick is a button like any other.
    assert.deepEqual(row("Run").buttons, ["right-trigger", "left-stick-press"]);
    // Drawn on a phone's screen with its name: nothing to explain.
    assert.equal(row("Jump").touch, undefined);
    assert.deepEqual(row("Turn left"), {
        label: "Turn left",
        actions: ["turnLeft"],
        keys: ["ArrowLeft"],
        buttons: [],
    });
});

test("what works everywhere comes before each part of the game", () => {
    const groups = controlsOf({
        shoot: {
            keyboard: ["KeyK"],
            gamepad: "button-b",
            group: "attack",
            hold: true,
            note: "With {finesse}: curled",
        },
        finesse: { gamepad: "right-bumper", group: "attack" },
        tackle: { keyboard: ["KeyK"], gamepad: "button-b", group: "defence" },
        sprint: { keyboard: ["ShiftLeft"], gamepad: "right-trigger" },
        // Nothing a player could press.
        idle: {},
    });
    assert.deepEqual(
        groups.map(({ id, label, rows }) => [
            id,
            label,
            rows.map((row) => row.label),
        ]),
        [
            ["", "", ["Sprint"]],
            ["attack", "Attack", ["Shoot", "Finesse"]],
            ["defence", "Defence", ["Tackle"]],
        ]
    );
    assert.equal(groups[1].rows[0].hold, true);
    assert.equal(groups[1].rows[0].note, "With {finesse}: curled");
});

test("the d-pad is shown where it is the only way", () => {
    const [group] = controlsOf({
        left: { gamepad: ["dpad-left"] },
        right: { gamepad: ["dpad-right"] },
        down: { gamepad: ["dpad-down"] },
    });
    assert.deepEqual(
        group.rows.map(({ buttons }) => buttons[0]),
        ["dpad-left", "dpad-right", "dpad-down"]
    );
});

test("a list from another window is cut to what a page shows", () => {
    const controls = controlsOf(starter);
    assert.deepEqual(cleanControls(controls), controls);
    assert.equal(cleanControls("no"), null);
    assert.equal(cleanControls([]), null);
    assert.equal(cleanControls([{ rows: [{ label: "Nothing" }] }]), null);
    const [group] = cleanControls([
        {
            id: 4,
            rows: [
                null,
                { label: " Jump ", keys: "Space", buttons: ["button-a", "x"] },
                { label: "x".repeat(400), keys: ["KeyA"], touch: "shout" },
            ],
        },
    ]);
    assert.equal(group.id, "");
    assert.deepEqual(group.rows[0], {
        label: "Jump",
        actions: [],
        keys: ["Space"],
        buttons: ["button-a"],
    });
    assert.equal(group.rows[1].label.length, 48);
    assert.equal(group.rows[1].touch, undefined);
    const many = [{ rows: Array(90).fill({ label: "One", keys: ["KeyA"] }) }];
    assert.equal(cleanControls(many)[0].rows.length, 40);
});
