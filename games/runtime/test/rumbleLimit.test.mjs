import assert from "node:assert/strict";
import test from "node:test";
import {
    PATTERN_MAX_MS,
    resetRumbleState,
    rumble,
    rumblePattern,
    rumbleState,
    stopRumble,
} from "../src/rumble.ts";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** A pad whose motors record what they were told. */
function fakePad(index = 0) {
    const log = [];
    const actuator = {
        effects: ["dual-rumble"],
        playEffect: (type, params) => {
            log.push({ type, ...params });
            return Promise.resolve("complete");
        },
        reset: () => {
            log.push({ type: "reset" });
            return Promise.resolve("complete");
        },
    };
    return {
        log,
        pad: {
            id: `Test pad ${index}`,
            index,
            connected: true,
            mapping: "standard",
            axes: [0, 0, 0, 0],
            buttons: [],
            vibrationActuator: actuator,
        },
    };
}

test("the SDK sends its own stop after every effect, and once more after", async () => {
    resetRumbleState();
    const { pad, log } = fakePad();
    await rumble({ weak: 0.5, strong: 0.5, ms: 30 }, { pad });
    assert.equal(rumbleState({ pad }), "playing");
    await wait(120);
    assert.equal(rumbleState({ pad }), "still");
    assert.deepEqual(
        log.map((one) => one.type),
        ["dual-rumble", "reset"]
    );
    await wait(300);
    assert.deepEqual(
        log.map((one) => one.type),
        ["dual-rumble", "reset", "reset"]
    );
    resetRumbleState();
});

test("one effect is never longer than 2.5 s", async () => {
    resetRumbleState();
    const { pad, log } = fakePad();
    await rumble({ weak: 1, strong: 1, ms: 99999 }, { pad });
    assert.equal(log[0].duration, 2500);
    resetRumbleState();
});

test("a looping pattern ends by itself", async () => {
    resetRumbleState();
    assert.equal(PATTERN_MAX_MS, 10000);
    const { pad, log } = fakePad();
    const pads = () => [pad];
    const was = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { getGamepads: pads },
    });
    try {
        rumblePattern([{ at: 0, weak: 0.2, ms: 20 }], { loop: 50, maxMs: 200 });
        await wait(450);
        const played = log.filter((one) => one.type === "dual-rumble").length;
        assert.ok(played >= 2 && played <= 5, `${played} plays`);
        await wait(200);
        assert.equal(
            log.filter((one) => one.type === "dual-rumble").length,
            played
        );
    } finally {
        Object.defineProperty(globalThis, "navigator", {
            configurable: true,
            value: was,
        });
        resetRumbleState();
    }
});

test("stopping reaches the pad that played, not only the one in use now", async () => {
    resetRumbleState();
    const first = fakePad(0);
    const second = fakePad(1);
    await rumble({ weak: 1, ms: 800 }, { pad: first.pad });
    await rumble({ weak: 1, ms: 800 }, { pad: second.pad });
    stopRumble();
    assert.equal(first.log[first.log.length - 1].type, "reset");
    assert.equal(second.log[second.log.length - 1].type, "reset");
    resetRumbleState();
});

/** Runs `body` with these pads as the browser's own. */
async function withPads(pads, body) {
    const was = globalThis.navigator;
    const set = (value) =>
        Object.defineProperty(globalThis, "navigator", {
            configurable: true,
            value,
        });
    set({ getGamepads: () => pads });
    try {
        await body();
    } finally {
        set(was);
        resetRumbleState();
    }
}

test("a pattern that ends leaves an effect started meanwhile alone", async () => {
    resetRumbleState();
    const { pad, log } = fakePad();
    await withPads([pad], async () => {
        rumblePattern([{ at: 0, weak: 0.4, ms: 80 }]);
        await wait(50);
        void rumble({ strong: 1, ms: 300 });
        await wait(150);
        assert.deepEqual(
            log.map((one) => one.type),
            ["dual-rumble", "dual-rumble"]
        );
    });
});

test("a caller in every frame goes quiet, with both stops sent", async () => {
    resetRumbleState();
    const { pad, log } = fakePad();
    const from = performance.now();
    // Asks without a pause until the pad rests, then for a while longer.
    while (rumbleState({ pad }) !== "resting") {
        void rumble({ weak: 1, strong: 1, ms: 100 }, { pad });
        await wait(8);
        assert.ok(performance.now() - from < 6000, "it never rested");
    }
    const played = log.filter((one) => one.type === "dual-rumble").length;
    for (let i = 0; i < 40; i++) {
        void rumble({ weak: 1, strong: 1, ms: 100 }, { pad });
        await wait(8);
    }
    assert.equal(
        log.filter((one) => one.type === "dual-rumble").length,
        played
    );
    assert.deepEqual(
        log.slice(-2).map((one) => one.type),
        ["reset", "reset"]
    );
    resetRumbleState();
});
