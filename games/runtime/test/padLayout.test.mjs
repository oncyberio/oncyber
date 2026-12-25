import assert from "node:assert/strict";
import test from "node:test";
import {
    describeDevices,
    dpadSpare,
    gamepadMap,
    readGamepad,
    scanControls,
} from "../src/devices.ts";
import {
    buttonLabel,
    onDeviceChange,
    padFamily,
    readPadState,
    remapReading,
    resetPadState,
} from "../src/pad.ts";
import { padGlyph } from "../src/padGlyphs.ts";
import {
    cleanLayout,
    cleanMap,
    padButtonNow,
    padLayout,
    padMap,
    sameLayout,
    setPadLayout,
    swapButtons,
} from "../src/padLayout.ts";
import { linkPadLayout, padLink } from "../src/padLink.ts";
import { padPicture } from "../src/padPicture.ts";

const input = {
    walk: { gamepad: ["left-stick-up", "dpad-up"] },
    shoot: {
        gamepad: "button-b",
        group: "attack",
        label: "Shoot",
        note: "With {sprint}: low",
    },
    shortPass: { gamepad: "button-a", group: "attack" },
    callForBall: { gamepad: "button-a", group: "attack" },
    tackle: { gamepad: "button-b", group: "defence" },
    sprint: { gamepad: "right-trigger", hold: 1000 },
    pause: { gamepad: ["button-select", "button-start"], fixed: true },
    tricks: { gamepad: "right-stick-x", label: "Tricks" },
};
const pad = (...down) => ({
    id: "054c",
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: down.includes(i),
        value: down.includes(i) ? 1 : 0,
    })),
});
test.afterEach(() => resetPadState());

test("rows come from game.json: a page for each group, every action named", () => {
    const { groups } = padMap(input);
    const always = [
        { button: "right-trigger", label: "Sprint", hold: true, shared: true },
        { button: "button-select", label: "Pause", fixed: true },
        { button: "right-stick", label: "Tricks", fixed: true },
    ];
    assert.deepEqual(
        groups.map((one) => [one.label, one.rows]),
        [
            [
                "Attack",
                [
                    {
                        button: "button-b",
                        label: "Shoot",
                        note: "With {right-trigger}: low",
                    },
                    { button: "button-a", label: "Short pass, Call for ball" },
                    ...always,
                ],
            ],
            ["Defence", [{ button: "button-b", label: "Tackle" }, ...always]],
        ]
    );
    for (const name of ["button-start", "dpad-down", "button-select"])
        assert.ok(!groups[0].free.includes(name), name);
    assert.ok(groups[0].free.includes("dpad-up"), "walking is the stick's");
    // Without groups there is one page, and sticks alone are none.
    const plain = padMap({ jump: { gamepad: "button-a" } }).groups;
    assert.deepEqual(plain[0].rows, [{ button: "button-a", label: "Jump" }]);
    assert.deepEqual(padMap({ tricks: input.tricks }).groups, []);
});

test("two buttons swap, on one page, and swapping back is the default", () => {
    const map = padMap(input);
    const once = swapButtons(map, {}, "attack", "button-b", "button-a");
    assert.equal(padButtonNow("button-b", "attack", once), "button-a");
    assert.equal(padButtonNow("button-a", "attack", once), "button-b");
    assert.equal(padButtonNow("button-b", "defence", once), "button-b");
    // Physical buttons: Cross is Shoot now, and moves on to R1.
    const twice = swapButtons(map, once, "attack", "button-a", "right-bumper");
    assert.equal(padButtonNow("button-b", "attack", twice), "right-bumper");
    assert.equal(padButtonNow("button-a", "attack", twice), "button-b");
    const back = swapButtons(map, once, "attack", "button-a", "button-b");
    assert.deepEqual(back, {});
    for (const no of ["button-start", "dpad-down", "button-select", "x"])
        assert.equal(swapButtons(map, once, "attack", "button-a", no), once);
});

test("what is on every page moves on every page", () => {
    const map = padMap(input);
    let layout = swapButtons(map, {}, "attack", "button-b", "button-a");
    layout = swapButtons(map, layout, "attack", "right-trigger", "button-a");
    // Sprint took Shoot's Cross; in defence Tackle's Circle is not touched.
    for (const group of ["attack", "defence", ""])
        assert.equal(
            padButtonNow("right-trigger", group, layout),
            "button-a",
            group
        );
    assert.equal(padButtonNow("button-b", "attack", layout), "right-trigger");
    assert.equal(padButtonNow("button-b", "defence", layout), "button-b");
    assert.deepEqual(cleanLayout(layout, map), layout);
    // Pages that disagree about it are no layout at all.
    const { attack } = layout;
    assert.deepEqual(cleanLayout({ attack }, map), {});
});

test("any number of swaps leaves every action on a button of its own", () => {
    const map = padMap(input);
    const [attack] = map.groups;
    const names = [
        ...attack.rows.filter((row) => !row.fixed).map((row) => row.button),
        ...attack.free,
    ];
    let layout = {};
    for (let i = 0; i < 200; i++) {
        const pick = (n) => names[(i * n + (i >> 2)) % names.length];
        layout = swapButtons(map, layout, "attack", pick(5), pick(3));
        const now = names.map((name) => padButtonNow(name, "attack", layout));
        assert.deepEqual([...now].sort(), [...names].sort());
        assert.deepEqual(cleanLayout(layout, map), layout);
    }
});

test("a stored layout that no longer holds goes back to the game's own", () => {
    const map = padMap(input);
    const swap = { "button-a": "button-b", "button-b": "button-a" };
    assert.deepEqual(cleanLayout({ attack: swap }, map), { attack: swap });
    for (const bad of [
        null,
        "x",
        { gone: swap },
        { attack: { "button-a": "button-b" } },
        { attack: { "button-a": "button-start", "button-start": "button-a" } },
        { attack: { "button-a": 3, 3: "button-a" } },
        JSON.parse('{"__proto__":{"button-a":"button-b"}}'),
    ])
        assert.deepEqual(cleanLayout(bad, map), {}, JSON.stringify(bad));
});

test("a map from another window is cut to what the screen can show", () => {
    const map = padMap(input, [
        { label: "Classic", buttons: { shoot: "button-x", gone: "button-y" } },
    ]);
    assert.deepEqual(cleanMap(JSON.parse(JSON.stringify(map))), map);
    assert.deepEqual(map.presets[0].layout.attack, {
        "button-b": "button-x",
        "button-x": "button-b",
    });
    for (const bad of [null, {}, { groups: [{}] }, { groups: [{ rows: 1 }] }])
        assert.equal(cleanMap(bad), null);
    const odd = cleanMap({
        groups: [
            {
                rows: [
                    { button: "button-a", label: 4 },
                    { button: "button-a", label: "Again" },
                    { button: "nope", label: "x" },
                ],
            },
        ],
    });
    assert.deepEqual(odd.groups[0].rows, [
        { button: "button-a", label: "Unnamed" },
    ]);
});

test("actions, readings and pictures all follow the player's buttons", () => {
    const map = padMap(input);
    const read = (...down) =>
        readGamepad(
            gamepadMap(input, dpadSpare(input), padButtonNow),
            pad(...down)
        );
    assert.equal(read(1).shoot, 1);
    let drawn = 0;
    const stop = onDeviceChange(() => drawn++);
    setPadLayout(swapButtons(map, {}, "attack", "button-b", "button-x"));
    stop();
    assert.equal(read(1).shoot, 0);
    assert.equal(read(1).tackle, 1);
    assert.equal(read(2).shoot, 1);
    const reading = readPadState(pad(2));
    assert.ok(remapReading(reading, "attack").buttons["button-b"].down);
    assert.equal(remapReading(reading, "defence"), reading);
    const attack = { group: "attack" };
    assert.equal(buttonLabel("button-b", "playstation", attack), "Square");
    assert.equal(buttonLabel("button-b", "playstation"), "Circle");
    assert.equal(
        padGlyph("button-b", "xbox", attack),
        padGlyph("button-x", "xbox", { exact: true })
    );
    // A menu's own press never moves.
    setPadLayout({ "": { "button-a": "button-b", "button-b": "button-a" } });
    assert.match(padGlyph("menu-select", "xbox"), />A</);
    assert.match(padGlyph("button-a", "xbox"), />B</);
});

test("a trigger moved to a plain button is all or nothing", () => {
    setPadLayout({
        "": { "right-trigger": "button-x", "button-x": "right-trigger" },
    });
    const reading = remapReading(readPadState(pad(2)));
    assert.equal(reading.rightTrigger, 1);
    assert.equal(remapReading(readPadState(pad(7))).rightTrigger, 0);
});

test("a game on its own keeps the layout; on the page, the page does", () => {
    const kept = new Map();
    globalThis.localStorage = {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
        removeItem: (key) => void kept.delete(key),
    };
    const sent = [];
    const start = () =>
        linkPadLayout({ game: "ball", input, post: (one) => sent.push(one) });
    const swap = swapButtons(
        padMap(input),
        {},
        "attack",
        "button-b",
        "button-a"
    );
    let one = start();
    assert.equal(sent[0].map.groups.length, 2);
    padLink().choose(swap);
    one.dispose();
    assert.deepEqual(padLayout(), {});
    one = start();
    assert.ok(sameLayout(padLayout(), swap));

    // The page answers: its layout counts, and it hears of a change.
    one.receive({ layout: {}, ask: true });
    assert.deepEqual(padLayout(), {});
    assert.ok(sent.at(-1).map);
    let closed = 0;
    padLink().closed = () => closed++;
    one.receive({ closed: true });
    one.receive({ closed: true });
    assert.equal(closed, 1);
    kept.clear();
    padLink().choose(swap);
    assert.deepEqual(sent.at(-1), { layout: swap });
    assert.equal(kept.size, 0);
    one.dispose();
    assert.equal(padLink(), undefined);

    // Nothing to change: nothing is said.
    sent.length = 0;
    linkPadLayout({
        game: "walk",
        input: { walk: input.walk },
        post: (m) => sent.push(m),
    }).dispose();
    assert.deepEqual(sent, []);
    delete globalThis.localStorage;
});

test("an Xbox pad over Bluetooth is not a PlayStation one", () => {
    assert.equal(padFamily("Xbox Wireless Controller"), "xbox");
    assert.equal(padFamily("Wireless Controller"), "playstation");
    assert.match(padPicture("xbox"), />LT</);
    assert.match(padPicture("playstation"), />R3</);
});

test("advice: names a player can read, and no reading past their buttons", () => {
    const codes = (bindings) =>
        describeDevices({
            devices: ["desktop", "gamepad"],
            runtime: { input: bindings },
        }).findings.map((one) => one.code);
    assert.deepEqual(codes({ action2: { gamepad: "button-a" } }), [
        "CONTROLLER_NAMES",
    ]);
    assert.deepEqual(
        codes({ action2: { gamepad: "button-a", label: "Short pass" } }),
        []
    );
    assert.deepEqual(codes({ jump: { gamepad: "button-a" } }), []);
    assert.deepEqual(
        scanControls(
            [{ path: "src/a.js", text: "navigator.getGamepads()[0]" }],
            input
        ).map((one) => one.code),
        ["CONTROLLER_RAW"]
    );
    // Motors driven past the SDK's limit: advice, with or without bindings.
    for (const text of [
        "pad.vibrationActuator.playEffect('dual-rumble', {})",
        "gp.hapticActuators[0].pulse(1, 200)",
    ])
        assert.deepEqual(
            scanControls([{ path: "src/feel.js", text }], {}).map(
                (one) => one.code
            ),
            ["CONTROLLER_RUMBLE_RAW"]
        );
    assert.deepEqual(
        scanControls([{ path: "src/feel.js", text: "rumble('hit')" }], {}).map(
            (one) => one.code
        ),
        []
    );
});
