// Live editing (src/live.ts): a new version takes over the running game's
// state through the lifecycle, and bad code never stays.
import assert from "node:assert/strict";
import test from "node:test";
import {
    LiveSession,
    MAX_GRAPHICS_RECOVERIES,
    connectLive,
    draftFrames,
} from "../src/live.ts";

const options = (swaps) => ({
    manifest: {
        input: { jump: { keyboard: ["Space"] } },
        assets: [],
        capabilities: [],
    },
    graphics: {},
    services: {
        identity: { id: "visitor", name: "R" },
        asset: async () => new ArrayBuffer(0),
        call: async () => null,
    },
    sendUI() {},
    onSwap: (swap) => swaps.push(swap),
});

/** A game whose score counts frames, from `step` a frame; `breaks` says where it throws. */
const version =
    (name, step = 1, breaks = "") =>
    () => {
        const game = { name, score: 0, disposed: false };
        versions.push(game);
        return {
            async prepare() {
                if (breaks === "prepare") throw new Error(`${name} prepare`);
            },
            enter() {},
            update() {
                if (breaks === "update") throw new Error(`${name} update`);
                game.score += step;
            },
            suspend: () => ({ score: game.score }),
            restore(state, how) {
                if (breaks === "restore") throw new Error(`${name} restore`);
                game.score = state.score;
                game.restores = [...(game.restores ?? []), how];
            },
            dispose() {
                game.disposed = true;
            },
            inspect: () => ({ name, score: game.score }),
        };
    };
let versions = [];
const settle = async (live) => {
    for (let i = 0; i < 20 && live.swapping; i++)
        await new Promise((r) => setTimeout(r, 1));
};
const play = (live, frames) => {
    for (let i = 0; i < frames; i++) live.tick(1 / 60);
};
const start = async (swaps) => {
    versions = [];
    const live = new LiveSession(version("v0"), options(swaps));
    await live.prepare();
    await live.enter({
        avatar: { id: "a", position: [0, 0, 0], rotation: [0, 0, 0, 1] },
        camera: {
            position: [0, 0, 0],
            target: [0, 0, 0],
            fov: 50,
            mode: "third",
        },
        party: [],
    });
    play(live, 5);
    return live;
};

test("a new version carries on from the running one's state", async () => {
    const swaps = [];
    const live = await start(swaps);
    live.swap(version("v1", 10), "1");
    await settle(live);
    assert.equal(live.version, "1");
    assert.equal(live.inspect().name, "v1");
    assert.equal(live.inspect().score, 5);
    play(live, 2);
    assert.equal(live.inspect().score, 25);
    assert.equal(versions[0].disposed, true);
    assert.equal(swaps[0].state, "applied");
});

test("a game is told whose state it restores: its own after a pause, another version's after a draft", async () => {
    const swaps = [];
    const live = await start(swaps);
    // A pause: the same game, with everything still in memory.
    await live.suspend();
    await live.restore();
    assert.deepEqual(versions[0].restores, [{ handed: false }]);
    // A draft: a new game that has only just entered, even when the state
    // it is handed is the same as the one it starts with.
    live.swap(version("v1"), "1");
    await settle(live);
    assert.deepEqual(versions[1].restores, [{ handed: true }]);
    // And a pause of that version is its own again.
    await live.suspend();
    await live.restore();
    assert.deepEqual(versions[1].restores, [
        { handed: true },
        { handed: false },
    ]);
});

test("a version that fails to start never runs; the old one carries on", async () => {
    const swaps = [];
    const live = await start(swaps);
    live.swap(version("bad", 1, "prepare"), "2");
    await settle(live);
    assert.equal(live.version, "");
    assert.equal(live.inspect().name, "v0");
    assert.equal(live.inspect().score, 5);
    assert.equal(live.phase, "entered");
    assert.equal(swaps[0].state, "failed");
    assert.match(swaps[0].error, /bad prepare/);
});

test("a version that throws on trial is rolled back with the state it had", async () => {
    const swaps = [];
    const live = await start(swaps);
    live.swap(version("throws", 1, "update"), "3");
    await settle(live);
    play(live, 1);
    await settle(live);
    assert.equal(live.inspect().name, "v0");
    assert.equal(live.inspect().score, 5);
    assert.deepEqual(
        swaps.map((s) => s.state),
        ["applied", "rolled-back"]
    );
});

test("the newest waiting version wins", async () => {
    const swaps = [];
    const live = await start(swaps);
    live.swap(version("a"), "a");
    live.swap(version("b"), "b");
    live.swap(version("c"), "c");
    await settle(live);
    await settle(live);
    assert.equal(live.version, "c");
    assert.ok(swaps.every((s) => s.state === "applied"));
    assert.ok(swaps.length <= 2);
});

test("a swap before the visit has entered waits for it", async () => {
    versions = [];
    const swaps = [];
    const live = new LiveSession(version("v0"), options(swaps));
    live.swap(version("early"), "e");
    await live.prepare();
    assert.equal(live.version, "");
    await live.enter({
        avatar: { id: "a", position: [0, 0, 0], rotation: [0, 0, 0, 1] },
        camera: {
            position: [0, 0, 0],
            target: [0, 0, 0],
            fov: 50,
            mode: "third",
        },
        party: [],
    });
    await settle(live);
    assert.equal(live.version, "e");
});

test("a kept value is made once and handed to every version", async () => {
    const { kept } = await import("../src/live.ts");
    let made = 0;
    const one = kept("test-renderer", () => ({ n: ++made }));
    const two = kept("test-renderer", () => ({ n: ++made }));
    assert.equal(one, two);
    assert.equal(made, 1);
});

test("an error's frames in the draft are found by the draft's address, innermost first", () => {
    const href = "https://site.example/api/games/live/yard/abc.def.js";
    const chrome = [
        "TypeError: Cannot read properties of undefined (reading 'enable')",
        `    at buildWorld (${href}:1:20481)`,
        `    at Object.prepare (${href}:1:99)`,
        "    at RuntimeSession.prepare (https://site.example/api/games/releases/yard/r1/assets/index-1.js:40:7)",
    ].join("\n");
    assert.deepEqual(draftFrames(chrome, href), [1, 20481, 1, 99]);
    const safari = `buildWorld@${href}:3:17\nprepare@${href}:9:2\n`;
    assert.deepEqual(draftFrames(safari, href), [3, 17, 9, 2]);
    // Nothing of the draft in the stack, or no stack: nothing said.
    assert.deepEqual(draftFrames("Error: x\n    at host.js:1:1", href), []);
    assert.deepEqual(draftFrames(undefined, href), []);
    assert.deepEqual(draftFrames(chrome, undefined), []);
});

test("the page is told where in the draft a swap failed, and never the stack", async () => {
    const href = "https://site.example/api/games/live/yard/token.js";
    const sent = [];
    const handlers = [];
    const parent = {
        postMessage: (data, origin) => sent.push({ data, origin }),
    };
    const win = {
        parent,
        location: new URL(
            "https://site.example/api/games/releases/yard/r1/index.html"
        ),
        addEventListener: (_, handler) => handlers.push(handler),
        removeEventListener() {},
    };
    const live = connectLive({ swap() {} }, win);
    // No draft was loaded from an address yet: only the error is said.
    live.report({
        version: "4",
        state: "rolled-back",
        ms: 12,
        error: "TypeError: x",
        stack: `TypeError: x\n    at update (${href}:1:777)`,
    });
    assert.deepEqual(sent.at(-1).data, {
        type: "oncyber:game:live-status",
        version: "4",
        state: "rolled-back",
        ms: 12,
        error: "TypeError: x",
    });
    assert.equal(sent.at(-1).origin, "https://site.example");
});

test("a press by someone beside the visitor stays theirs through a live session", async () => {
    versions = [];
    let context;
    const live = new LiveSession(
        (given) => {
            context = given;
            return version("v0")();
        },
        {
            ...options([]),
            manifest: {
                input: { shoot: { gamepad: "button-x" } },
                assets: [],
                capabilities: [],
            },
        }
    );
    await live.prepare();
    await live.enter({
        avatar: { id: "a", position: [0, 0, 0], rotation: [0, 0, 0, 1] },
        camera: {
            position: [0, 0, 0],
            target: [0, 0, 0],
            fov: 50,
            mode: "third",
        },
        party: [],
    });
    live.action("shoot", 1, "self.2");
    assert.equal(context.player("self.2").pressed.shoot, true);
    assert.equal(context.pressed.shoot, false);
    live.action("shoot", 0, "self.2");
    live.action("shoot");
    assert.equal(context.pressed.shoot, true);
    assert.equal(context.player("self.2").input.shoot, 0);
});

// The host owns one stage and continues to update its surface on resize.
function surface() {
    const stage = {
        id: "stage",
        cloneNode() {
            return { ...this };
        },
        replaceWith(canvas) {
            assert.equal(this, graphics.canvas);
            assert.notEqual(this, canvas);
            assert.equal(canvas.id, this.id);
        },
    };
    const graphics = {
        canvas: stage,
        device: {},
        context: {},
        width: 412,
        get pixelRatio() {
            return this.width > 500 ? 1 : 2;
        },
    };
    return graphics;
}

const visit = { party: [], arrival: { from: "direct", view: null } };
function recovery(extra = () => ({})) {
    const games = [],
        errors = [],
        swaps = [];
    const graphics = surface();
    const make = (ctx) => {
        const game = {
            ctx,
            id: games.length,
            score: 0,
            retired: 0,
            lost: ctx.graphics.deviceLost,
            canvas: ctx.graphics.canvas,
            webgl: ctx.graphics.webgl,
            async prepare() {},
            enter(continuity) {
                game.visit = continuity;
            },
            update() {
                game.score++;
            },
            suspend() {
                return { score: game.score };
            },
            restore(state, how) {
                game.score = state.score;
                game.handed = how.handed;
            },
            dispose() {
                game.retired++;
            },
            inspect() {
                return { score: game.score };
            },
        };
        games.push(game);
        return Object.assign(game, extra(game));
    };
    const live = new LiveSession(make, {
        ...options(swaps),
        graphics,
        onError: (error) => errors.push(error),
    });
    return { live, graphics, games, errors, swaps };
}

test("a lost GPU cannot hold prepare open or make a game enter early", async () => {
    const { live, games, graphics } = recovery((game) =>
        game.id
            ? {}
            : {
                  prepare() {
                      game.lost();
                      return new Promise(() => {}); // a compile which will never finish
                  },
              }
    );
    await live.prepare();
    assert.equal(games[0].webgl, undefined);
    assert.equal(games[0].retired, 1);
    assert.ok(games[0].ctx.signal.aborted);
    assert.equal(live.phase, "ready");
    assert.equal(games[1].visit, undefined);
    assert.notEqual(games[1].canvas, games[0].canvas);
    assert.equal(games[1].canvas, graphics.canvas);
    assert.equal(games[1].webgl, true);
    assert.equal(games[1].ctx.graphics.context, undefined);
    assert.equal(games[1].ctx.graphics.device, undefined);
    graphics.width = 800;
    assert.equal(games[1].ctx.graphics.width, 800);
    assert.equal(games[1].ctx.graphics.pixelRatio, 1);
    games[1].lost();
    await live.enter(visit);
    assert.equal(games.length, 3);
    assert.equal(live.phase, "entered");
    assert.deepEqual(games[2].visit, visit);
    assert.equal(games[2].handed, undefined);
    await live.dispose();
});

test("loss during enter retries the same visit, without initial state to hand over", async () => {
    const { live, games } = recovery((game) =>
        game.id
            ? {}
            : {
                  enter(data) {
                      data.arrival.from = "lobby";
                      game.lost();
                      throw new Error("device lost");
                  },
              }
    );
    await live.prepare();
    await live.enter(visit);
    assert.equal(live.phase, "entered");
    assert.deepEqual(games[1].visit, visit);
    assert.equal(games[1].handed, undefined);
    await live.dispose();
});

test("recovery keeps state, focus and continuity across multiple losses without applying a draft", async () => {
    const { live, games, swaps } = recovery((game) =>
        game.id === 1
            ? {
                  prepare: () => game.lost(),
              }
            : {}
    );
    await live.prepare();
    await live.enter(visit);
    play(live, 5);
    live.setInputPaused(true, "chat");
    games[0].lost();
    games[0].lost();
    play(live, 3);
    await settle(live);
    games[0].lost();
    games[1].lost();
    assert.equal(live.swapping, false);
    assert.deepEqual(
        games.map((g) => g.retired),
        [1, 1, 0]
    );
    assert.equal(live.inspect().hostGraphicsRecoveries, 2);
    assert.equal(games[2].handed, true);
    assert.deepEqual(games[2].visit, visit);
    assert.equal(live.inputPaused, true);
    assert.equal(live.inspect().score, 5);
    assert.deepEqual(swaps, []);
    live.tick(0.01);
    assert.equal(live.inspect().score, 6);
    await live.dispose();
    games[2].lost();
    assert.equal(live.phase, "disposed");
    assert.equal(live.swapping, false);
});

test("a suspended game stays suspended and a queued draft gets the right snapshot", async () => {
    const { live, games, swaps } = recovery();
    await live.prepare();
    await live.enter(visit);
    play(live, 3);
    await live.suspend();
    games[0].lost();
    live.swap(version("draft"), "1");
    await settle(live);
    assert.equal(live.version, "1");
    assert.equal(live.phase, "suspended");
    assert.equal(live.inspect().score, 3);
    assert.deepEqual(
        swaps.map((s) => s.state),
        ["applied"]
    );
    await live.restore();
    play(live, 1);
    assert.equal(live.inspect().score, 4);
    await live.dispose();
});

test("a game that can replace only its renderer keeps its simulation and ignores an old device", async () => {
    let rebuilt = 0;
    const { live, games } = recovery((game) => ({
        rebuildGraphics() {
            assert.notEqual(game.canvas, game.ctx.graphics.canvas);
            assert.equal(game.ctx.graphics.webgl, true);
            rebuilt++;
            game.notify = game.ctx.graphics.deviceLost;
        },
    }));
    await live.prepare();
    await live.enter(visit);
    play(live, 3);
    games[0].lost();
    await settle(live);
    assert.equal(rebuilt, 1);
    assert.equal(live.frames, 3);
    await live.suspend();
    games[0].lost();
    assert.equal(live.swapping, false);
    games[0].notify();
    await settle(live);
    assert.equal(rebuilt, 2);
    assert.equal(live.phase, "suspended");
    assert.equal(games.length, 1);
    assert.equal(games[0].retired, 0);
    await live.restore();
    play(live, 1);
    assert.equal(live.inspect().score, 4);
    await live.dispose();
});

test("device loss has a visit-wide limit and one terminal error", async () => {
    const { live, games, errors } = recovery();
    await live.prepare();
    await live.enter(visit);
    for (let i = 0; i <= MAX_GRAPHICS_RECOVERIES; i++) {
        games.at(-1).lost();
        await settle(live);
    }
    assert.equal(live.phase, "failed");
    assert.equal(errors.length, 1);
    assert.equal(live.failure, errors[0]);
    assert.match(live.failure.message, /GRAPHICS_RECOVERY_LIMIT/);
    assert.equal(games.length, MAX_GRAPHICS_RECOVERIES + 1);
    assert.ok(games.every((g) => g.retired === 1));
    await live.dispose();
});

test("disposing while the replacement loads cancels work and never resurrects the game", async () => {
    const started = Promise.withResolvers();
    const { live, games, errors } = recovery((game) =>
        !game.id
            ? {}
            : {
                  prepare() {
                      started.resolve();
                      return new Promise(() => {});
                  },
              }
    );
    await live.prepare();
    await live.enter(visit);
    games[0].lost();
    await started.promise;
    await live.dispose();
    assert.equal(live.phase, "disposed");
    assert.ok(games.every((g) => g.retired === 1 && !g.handed));
    assert.deepEqual(errors, []);
});
