import assert from "node:assert/strict";
import test from "node:test";
import { connectPage } from "../src/page.ts";
import { LiveSession } from "../src/live.ts";

class Port extends EventTarget {
    sent = [];
    closed = false;
    postMessage(value, transfer) {
        if (value && typeof value === "object") {
            assert.equal(transfer.length, 1);
            assert.equal(transfer[0], value);
        }
        this.sent.push(value);
    }
    ask(data = "frame") {
        this.onmessage?.({ data });
    }
    close() {
        this.closed = true;
    }
}

async function frame(t, drawCastHud) {
    const parent = {};
    const origin = "https://oo.test";
    let receive;
    const page = connectPage({
        drawCastHud,
        window: {
            parent,
            location: { origin },
            addEventListener: (_, handler) => (receive = handler),
            removeEventListener: () => (receive = undefined),
        },
    });
    const connect = (port, extra = {}) =>
        receive({
            source: parent,
            origin,
            data: { type: "oncyber:game:party-mirror" },
            ports: [port],
            ...extra,
        });
    class Stage {
        width = 1920;
        height = 1080;
        frame = 0;
    }
    const copies = [];
    class Copy {
        constructor(width, height) {
            this.width = width;
            this.height = height;
            this.size = [width, height];
            copies.push(this);
        }
        getContext() {
            return {
                save() {},
                restore() {},
                drawImage: (source, x, y, width, height) => {
                    assert.deepEqual(
                        [x, y, width, height],
                        [0, 0, ...this.size]
                    );
                    this.frame = source.frame;
                },
            };
        }
        transferToImageBitmap() {
            return { size: this.size, frame: this.frame };
        }
    }
    globalThis.HTMLCanvasElement = Stage;
    globalThis.OffscreenCanvas = Copy;
    const graphics = { canvas: new Stage() };
    const live = new LiveSession(
        () => ({
            prepare() {},
            enter() {},
            update() {
                graphics.canvas.frame++;
            },
            suspend: () => ({}),
            restore() {},
            dispose() {},
            inspect: () => ({}),
        }),
        {
            manifest: { input: {}, assets: [], capabilities: [] },
            graphics,
            services: { identity: { id: "player", name: "Visitor" } },
            sendUI() {},
        }
    );
    t.after(async () => {
        delete globalThis.HTMLCanvasElement;
        delete globalThis.OffscreenCanvas;
        page.dispose();
        await live.dispose();
    });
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
    return {
        page,
        live,
        graphics,
        copies,
        connect,
        tick: () => live.tick(1 / 60),
    };
}

test("only the frame's own page can open a single reply port", async (t) => {
    const { connect, page } = await frame(t);
    const port = new Port();
    connect(port, { source: {} });
    connect(port, { origin: "https://another.test" });
    connect(port, { ports: [port, new Port()] });
    assert.deepEqual(port.sent, []);
    connect(port);
    assert.deepEqual(port.sent, ["ready"]);
    page.dispose();
    assert.ok(port.closed);
});

test("one bounded bitmap after the next tick, only on demand", async (t) => {
    const { connect, tick, graphics, copies } = await frame(t);
    const port = new Port();
    connect(port);
    tick();
    assert.equal(copies.length, 0);
    port.ask();
    port.ask();
    assert.equal(graphics.canvas.frame, 1);
    tick();
    tick();
    assert.deepEqual(port.sent, ["ready", { size: [640, 360], frame: 2 }]);
    port.ask();
    tick();
    assert.equal(copies.length, 1);
    graphics.canvas.width = 540;
    port.ask();
    tick();
    assert.deepEqual(port.sent.at(-1), { size: [180, 360], frame: 5 });
    port.ask("stop");
    assert.ok(port.closed);
});

test("a TV and the party preview pull independent sizes from the same draw", async (t) => {
    const seen = [];
    const { connect, tick, graphics, page } = await frame(t, (_, w, h) =>
        seen.push([w, h])
    );
    const tv = new Port(),
        mini = new Port();
    const data = { type: "oncyber:game:party-mirror", purpose: "cast" };
    connect(tv, { data });
    connect(mini);
    graphics.canvas.width = 3840;
    graphics.canvas.height = 2160;
    tv.ask();
    tv.ask();
    mini.ask();
    tick();
    assert.deepEqual(tv.sent, ["ready", { size: [1920, 1080], frame: 1 }]);
    assert.deepEqual(mini.sent, ["ready", { size: [640, 360], frame: 1 }]);
    assert.deepEqual(seen, [[1920, 1080]]);
    tv.ask("stop");
    mini.ask();
    tick();
    assert.equal(seen.length, 1);
    assert.ok(tv.closed);
    assert.equal(mini.sent.at(-1).frame, 2);
    page.dispose();
    assert.ok(mini.closed);
});

test("a suspended game never draws for the mirror or answers a replaced port", async (t) => {
    const { connect, live, tick, copies } = await frame(t);
    const first = new Port();
    connect(first);
    first.ask();
    await live.suspend();
    tick();
    assert.equal(copies.length, 0);
    const next = new Port();
    connect(next);
    assert.ok(first.closed);
    await live.restore();
    tick();
    assert.equal(copies.length, 0);
    next.ask();
    await live.dispose();
    assert.ok(next.closed);
    assert.equal(copies.length, 0);
});

test("an unsupported surface only ends the mirror, never the game", async (t) => {
    const { connect, tick, live, graphics } = await frame(t);
    const port = new Port();
    connect(port);
    graphics.canvas = { width: 640, height: 360, frame: 0 };
    port.ask();
    tick();
    tick();
    assert.deepEqual(port.sent, ["ready", null]);
    assert.ok(port.closed);
    assert.equal(live.frames, 2);
    delete globalThis.OffscreenCanvas;
    const unsupported = new Port();
    connect(unsupported);
    assert.deepEqual(unsupported.sent, [null]);
    assert.ok(unsupported.closed);
});

test("a bitmap that cannot be transferred is released locally", async (t) => {
    const { connect, tick, live } = await frame(t);
    const port = new Port();
    let released = false;
    OffscreenCanvas.prototype.transferToImageBitmap = () => ({
        close: () => (released = true),
    });
    connect(port);
    port.postMessage = (value) => {
        if (value) throw new Error("DataCloneError");
        port.sent.push(value);
    };
    port.ask();
    tick();
    assert.ok(released);
    assert.ok(port.closed);
    assert.deepEqual(port.sent, ["ready", null]);
    assert.equal(live.phase, "entered");
});
