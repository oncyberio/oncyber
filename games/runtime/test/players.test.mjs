import assert from "node:assert/strict";
import test from "node:test";
import { describeDevices } from "../src/devices.ts";
import { validateParty } from "../src/manifest.ts";
import { activePad, readPad, resetPadState } from "../src/pad.ts";
import {
    onPadPlayers,
    padOwner,
    padPlayers,
    readPadPlayers,
    setPadPlayers,
} from "../src/players.ts";
import {
    isLocal,
    matchAuthority,
    pauseMode,
    readRoster,
} from "../src/roster.ts";
import { rumble } from "../src/rumble.ts";
import { RuntimeSession } from "../src/index.ts";

const pads = (t, count = 2) => {
    const list = Array.from({ length: count }, (_, index) => ({
        id: `Pad ${index}`,
        index,
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({
            pressed: false,
            value: 0,
        })),
        felt: [],
        vibrationActuator: {
            playEffect(_, effect) {
                list[index].felt.push(effect);
                return Promise.resolve();
            },
        },
    }));
    const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { getGamepads: () => list },
    });
    resetPadState();
    t.after(() => {
        resetPadState();
        Object.defineProperty(globalThis, "navigator", before);
    });
    list.press = (index, button, on = true) =>
        (list[index].buttons[button] = { pressed: on, value: on ? 1 : 0 });
    return list;
};

test("what the page says about the controllers is bounded", () => {
    assert.deepEqual(readPadPlayers("no"), []);
    assert.deepEqual(
        readPadPlayers([
            { id: "a.2", pad: 1 },
            { id: "a.2", pad: 3 },
            { id: "b", pad: 1 },
            { id: "", pad: -1 },
            { id: "", pad: 2 },
            { id: "a.3", pad: "x" },
            null,
        ]),
        [
            { id: "a.2", pad: 1 },
            { id: "", pad: 2 },
            { id: "a.3", pad: -1 },
        ]
    );
});

test("each person reads their own controller, and one being asked reads for nobody", (t) => {
    const list = pads(t, 3);
    let told = 0;
    t.after(onPadPlayers(() => told++));
    setPadPlayers([
        { id: "a.2", pad: 1 },
        { id: "", pad: 2 },
    ]);
    setPadPlayers([
        { id: "a.2", pad: 1 },
        { id: "", pad: 2 },
    ]);
    assert.equal(told, 1);
    assert.deepEqual(padPlayers(), [{ id: "a.2", pad: 1 }]);
    assert.equal(padOwner(0), "");
    assert.equal(padOwner(1), "a.2");
    assert.equal(padOwner(2), null);
    list.press(1, 0);
    list.press(2, 0);
    assert.equal(activePad().index, 0);
    assert.equal(readPad().buttons["button-a"].down, false);
    assert.equal(readPad({ player: "a.2" }).buttons["button-a"].down, true);
    assert.equal(readPad({ player: "a.2" }).buttons["button-a"].down, false);
    assert.equal(readPad({ player: "nobody" }).connected, false);
});

test("without a second player every controller is the visitor's", (t) => {
    const list = pads(t);
    list.press(1, 0);
    assert.equal(activePad().index, 1);
    assert.equal(readPad().buttons["button-a"].down, true);
});

test("a rumble is felt by the player it is for", (t) => {
    const list = pads(t);
    setPadPlayers([{ id: "a.2", pad: 1 }]);
    void rumble("hit", { player: "a.2" });
    assert.equal(list[0].felt.length, 0);
    assert.equal(list[1].felt.length, 1);
    void rumble("hit");
    assert.equal(list[0].felt.length, 1);
});

const person = (id, order, more = {}) => ({
    id,
    session: more.with ? "" : `s-${id}`,
    name: id,
    seat: "player",
    state: "here",
    order,
    ...more,
});

test("someone beside a member is local there, and never runs the match", () => {
    const roster = readRoster({
        self: "a",
        host: "a",
        members: [
            person("a", 0),
            person("a.2", 0.2, { with: "a" }),
            person("b", 1),
            person("b.2", 1.2, { with: "b" }),
            person("c", 2, { with: "nobody" }),
            person("d", 3, { with: "a.2" }),
        ],
    });
    const withs = roster.members.map((m) => m.with);
    assert.deepEqual(withs, [
        undefined,
        "a",
        undefined,
        "b",
        undefined,
        undefined,
    ]);
    assert.deepEqual(
        roster.members.map((m) => isLocal(roster, m.id)),
        [true, true, false, false, false, false]
    );
    assert.equal(matchAuthority(roster, ["a.2", "b"]), "a");
    assert.equal(matchAuthority(roster, ["b", "b.2"]), "b");
    assert.equal(matchAuthority({ ...roster, host: "" }, ["b.2", "a.2"]), "a");
});

test("Start stops a match only when everyone in it is on this computer", () => {
    const roster = readRoster({
        self: "a",
        host: "a",
        members: [
            person("a", 0),
            person("a.2", 0.2, { with: "a" }),
            person("b", 1),
        ],
    });
    assert.equal(pauseMode(roster, ["a"]), "solo");
    assert.equal(pauseMode(roster, ["a", "a.2"]), "solo");
    assert.equal(pauseMode(roster, ["a", "b"]), "multiplayer");
    // A CPU isn't on the roster, and nobody waits for it.
    assert.equal(pauseMode(roster, ["a", "cpu-1"]), "solo");
    assert.equal(pauseMode(readRoster(null), ["self"]), "solo");
});

test("party.local is how many fit on one computer", () => {
    const party = (local, sizes = [1, 8]) =>
        validateParty({
            sizes,
            formats: [{ id: "duel", label: "Duel", sizes: [2] }],
            local,
        }).filter((error) => /party\.local/.test(error));
    assert.deepEqual(party(undefined), []);
    assert.deepEqual(party(2), []);
    for (const bad of [1, 5, 2.5, "2"]) assert.equal(party(bad).length, 1);
    assert.equal(party(4, [1, 2]).length, 1);
});

test("a game for two on controllers is advised to take both on one computer", () => {
    const found = (party, devices = ["desktop", "gamepad"]) =>
        describeDevices({ devices, party, runtime: { input: {} } })
            .findings.map((one) => one.code)
            .includes("CONTROLLER_TOGETHER");
    const formats = [
        { id: "duel", sizes: [2] },
        { id: "solo", sizes: [1, 2] },
    ];
    assert.equal(found({ formats, solo: "solo" }), true);
    assert.equal(found({ formats, solo: "solo", local: 2 }), false);
    assert.equal(found({ formats: [formats[1]], solo: "solo" }), false);
    assert.equal(found({ formats, solo: "solo" }, ["desktop"]), false);
    assert.equal(found(undefined), false);
});

test("a game reads each person's actions, and lets go when their pad is gone", async (t) => {
    const list = pads(t);
    const frames = [];
    const globals = {
        window: { addEventListener() {}, removeEventListener() {} },
        requestAnimationFrame: (run) => frames.push(run),
        cancelAnimationFrame() {},
    };
    for (const [key, value] of Object.entries(globals))
        Object.defineProperty(globalThis, key, {
            configurable: true,
            writable: true,
            value,
        });
    const input = { shoot: { gamepad: ["button-x"] } };
    let context;
    const session = new RuntimeSession(
        (given) => {
            context = given;
            return {
                async prepare() {},
                enter() {},
                update() {},
                suspend: () => null,
                restore() {},
                dispose() {},
                inspect: () => ({}),
            };
        },
        {
            manifest: { input, assets: [], capabilities: [] },
            graphics: {},
            services: { identity: { id: "v", name: "V" } },
            sendUI() {},
        }
    );
    await session.prepare();
    await session.enter({
        avatar: { id: "v", position: [0, 0, 0], rotation: [0, 0, 0, 1] },
        camera: {
            position: [0, 1, 4],
            target: [0, 1, 0],
            fov: 50,
            mode: "third-person",
        },
        party: [],
    });
    const { bindDeviceControls } = await import("../src/deviceControls.ts");
    const controls = bindDeviceControls(session, input);
    t.after(() => {
        controls.dispose();
        for (const key of Object.keys(globals)) delete globalThis[key];
    });
    const poll = () => frames.shift()();
    setPadPlayers([{ id: "self.2", pad: 1 }]);
    list.press(1, 2);
    poll();
    // Nobody came along: whatever the game calls the visitor is them.
    assert.equal(context.player("self"), context.player());
    const second = context.player("self.2");
    assert.equal(context.input.shoot, 0);
    assert.equal(second.input.shoot, 1);
    assert.equal(second.pressed.shoot, true);
    assert.equal(context.player().input.shoot, 0);
    assert.equal(context.player("someone").input.shoot, 0);
    list.press(0, 2);
    poll();
    assert.equal(context.player().input.shoot, 1);
    assert.equal(context.pressed.shoot, true);
    // Unplugged, with the button still down.
    setPadPlayers([{ id: "self.2", pad: -1 }]);
    assert.equal(second.input.shoot, 0);
    assert.equal(context.input.shoot, 1);
});
