import assert from "node:assert/strict";
import test from "node:test";
import { reportHealth } from "../src/health.ts";
import { NO_DOWNLOADS, addDownload, watchDownloads } from "../src/downloads.ts";

const NOW = 1_766_700_000;
const made = (ago) => [{ name: "made", duration: NOW - ago }];
const file = (transferSize, encodedBodySize, serverTiming) => ({
    name: "https://oncyber.test/api/games/releases/ace/1/assets/secret.glb",
    transferSize,
    encodedBodySize,
    serverTiming,
});

test("files are told apart by where they came from, and never named", () => {
    const totals = { ...NO_DOWNLOADS };
    for (const entry of [
        file(1300, 1000, made(3600)), // a CDN's copy, an hour old
        file(2300, 2000, made(1)), // the server's own answer
        file(0, 4000, made(1)), // the browser's cache
        file(300, 5000), // says nothing about where
        file(0, 0), // another site's, sizes withheld
        { name: "blob:null/1", transferSize: 0, encodedBodySize: 9 },
    ])
        addDownload(totals, entry, NOW);
    assert.deepEqual(totals, {
        files: 5,
        unseen: 1,
        cached: 1,
        networkBytes: 3900,
        cdnBytes: 1300,
        originBytes: 2300,
        bodyBytes: 12000,
    });
});

/** A window whose resource observer the test drives. */
function observed(win = {}) {
    const observers = [];
    win.PerformanceObserver = class {
        constructor(callback) {
            this.callback = callback;
        }
        observe(options) {
            assert.deepEqual(options, { type: "resource", buffered: true });
            observers.push(this);
        }
        disconnect() {
            observers.splice(observers.indexOf(this), 1);
        }
    };
    win.load = (...entries) =>
        observers.forEach((o) => o.callback({ getEntries: () => entries }));
    win.observers = observers;
    return win;
}

test("each take is what is new since the last", () => {
    const win = observed();
    const watch = watchDownloads(win, (url) => url.endsWith(".glb"));
    assert.equal(watch.take(), null);
    win.load(file(10, 5), { name: "https://x.test/a.js", transferSize: 9 });
    assert.equal(watch.take().files, 1);
    assert.equal(watch.take(), null);
    watch.stop();
    assert.equal(win.observers.length, 0);
    // A browser without the observer reports nothing, and breaks nothing.
    assert.equal(watchDownloads({}).take(), null);
});

test("the frame tells the page its totals now and then, a bounded number of times", () => {
    const frames = [];
    const listeners = {};
    const sent = [];
    const win = observed({
        document: {
            hidden: false,
            addEventListener: (type, f) => (listeners[type] = f),
            removeEventListener() {},
        },
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: (f) => frames.push(f),
        cancelAnimationFrame() {},
    });
    const health = reportHealth({
        target: win,
        post: (message) => message.kind === "downloads" && sent.push(message),
    });
    const at = (now) => frames.shift()(now);
    at(16);
    win.load(file(1300, 1000));
    at(5000);
    assert.equal(sent.length, 0);
    at(10016);
    assert.deepEqual(sent, [
        {
            type: "oncyber:game:health",
            kind: "downloads",
            ...NO_DOWNLOADS,
            files: 1,
            networkBytes: 1300,
            bodyBytes: 1000,
        },
    ]);
    at(30000); // Nothing new: nothing said.
    assert.equal(sent.length, 1);
    win.load(file(0, 7));
    win.document.hidden = true;
    listeners.visibilitychange();
    assert.equal(sent.length, 2);
    win.document.hidden = false;
    for (let i = 0; i < 50; i++) {
        win.load(file(1, 1));
        at(60000 + i * 10000);
    }
    assert.equal(sent.length, 20);
    health.dispose();
    assert.equal(win.observers.length, 0);
});
