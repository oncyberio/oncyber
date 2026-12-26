import assert from "node:assert/strict";
import test from "node:test";
import { createRoomClock, DRIFT, THEN_EVERY } from "../src/roomClock.ts";
import { createPartyLink } from "../src/partyLink.ts";

/** A frame and a room with clocks of their own, and a route between them. */
function world({ up, down, drift = 0, grain = 0, seed = 7 }) {
    let real = 0,
        slept = 0,
        offset = 5_000_000;
    const queue = [];
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const local = () => 1000 + (real - slept) * (1 + drift);
    const shown = () =>
        grain ? Math.floor(local() / grain) * grain : local() + 1e-7;
    let asked = 0,
        room = "one";
    const clock = createRoomClock((id) => {
        asked++;
        const there = real + up(random);
        queue.push({ at: there + down(random), id, answer: there });
    }, shown);
    return {
        clock,
        get asked() {
            return asked;
        },
        sleep: (ms) => ((real += ms), (slept += ms)),
        move: (to) => ((offset += to), (room = "two")),
        /** Runs for `ms`, and gives the last reading with its true error. */
        run(ms) {
            let last = null;
            for (const end = real + ms; real < end; ) {
                real += 4;
                for (const item of queue.filter((q) => q.at <= real)) {
                    queue.splice(queue.indexOf(item), 1);
                    clock.receive(item.id, item.answer + offset, room);
                }
                const read = clock.time();
                if (!read) continue;
                last = { ...read, off: read.time - (real + offset) };
                assert.ok(
                    Math.abs(last.off) <= last.error + 1e-6,
                    `off by ${last.off}, claimed ${last.error}`
                );
            }
            return last;
        },
    };
}

test("the claimed limit always holds: uneven routes, jitter, drift, coarse clocks", () => {
    const routes = [
        [() => 5, () => 5],
        [() => 40, () => 4],
        [() => 4, () => 40],
        [(r) => 10 + 60 * r() ** 3, (r) => 20 + 90 * r() ** 3],
    ];
    for (const [up, down] of routes)
        for (const drift of [-DRIFT / 2, 0, DRIFT / 2])
            for (const grain of [0, 0.1, 1])
                assert.ok(world({ up, down, drift, grain }).run(60_000));
});

test("slow answers never spoil what a quick one proved", () => {
    const up = (r) => 6 + (r() < 0.7 ? 80 * r() : 0),
        down = (r) => 6 + (r() < 0.7 ? 80 * r() : 0);
    assert.ok(world({ up, down }).run(60_000).error < 20);
});

test("a computer that slept and a room that moved start again", () => {
    const w = world({ up: () => 5, down: () => 5 });
    w.run(5000);
    w.move(-90_000);
    // Until the new room answers, the old time stands: nobody can know.
    const { clock } = w;
    clock.reset();
    assert.equal(clock.time(), null);
    assert.ok(w.run(5000).error < 8);
});

test("ranges that exclude each other leave the newest", () => {
    let t = 0.5;
    const clock = createRoomClock(
        () => {},
        () => t
    );
    clock.time();
    t = 10.5;
    clock.receive(1, 1000, "a");
    t = 500.5;
    clock.time();
    t = 510.5;
    // The page's clock stood still for three seconds in between.
    clock.receive(2, 1000 + 500 + 3000, "a");
    const { time, error } = clock.time();
    assert.ok(Math.abs(time - 4505) < 6 && error < 6);
    // Another room's clock counts from the start, even when it seems to fit.
    t = 1000.5;
    clock.time();
    t = 1040.5;
    clock.receive(3, 5015, "b");
    assert.ok(clock.time().error > 15);
});

test("asks quickly at first, then rarely, and forgets a room that went quiet", () => {
    let t = 0.5,
        asked = 0;
    const clock = createRoomClock(
        () => asked++,
        () => t
    );
    for (; t < 3000; t += 10) clock.time();
    assert.equal(asked, 6);
    clock.receive(6, 7000, "a");
    // Answers nobody asked for, or twice, or not numbers, change nothing.
    const before = asked;
    clock.receive(6, 1, "a");
    clock.receive(99, 1, "a");
    clock.receive(5, "soon", "a");
    assert.equal(asked, before);
    for (; t < 2 * THEN_EVERY + 3000; t += 10) clock.time();
    assert.equal(asked, 8);
    t += 60_000;
    assert.equal(clock.time(), null);
});

test("a party link asks only when the game wants the time and has company", () => {
    const posted = [],
        page = { postMessage: (message) => posted.push(message) };
    let hear;
    const scope = {
        parent: page,
        location: new URL(
            "https://game.example/?parentOrigin=https%3A%2F%2Foncyber.io"
        ),
        addEventListener: (_, handler) => (hear = handler),
        removeEventListener() {},
    };
    let link;
    try {
        link = createPartyLink("", scope);
    } catch (error) {
        assert.fail(error);
    }
    assert.equal(link.time(), null);
    assert.deepEqual(posted, []);
    link.roster = { ...link.roster, members: [{ id: "a" }, { id: "b" }] };
    assert.equal(link.time(), null);
    assert.deepEqual(posted, [{ type: "oncyber:game:room-time", id: 1 }]);
    assert.ok(hear);
});

test("a time from edge clocks says so and carries how far they can disagree", () => {
    let t = 0.5;
    const clock = createRoomClock(
        () => {},
        () => t
    );
    clock.time();
    t = 10.5;
    clock.receive(1, 1000, "edge", -1);
    assert.equal(clock.time(), null);
    t = 500.5;
    clock.time();
    t = 510.5;
    clock.receive(2, 1500, "edge", 5.5);
    const edge = clock.time();
    assert.equal(edge.source, "edge");
    assert.ok(edge.error > 10 && edge.error < 11);
    // The edge went away and the room answers: its own time, from the start.
    t = 1000.5;
    clock.time();
    t = 1010.5;
    clock.receive(3, 70, "ab");
    const room = clock.time();
    assert.equal(room.source, "room");
    assert.ok(room.error < 6 && Math.abs(room.time - 75) < 1);
});
