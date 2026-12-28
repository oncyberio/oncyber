import assert from "node:assert/strict";
import test from "node:test";
import {
    createMatchChannel,
    MATCH_MAX_BYTES,
    packetBytes,
} from "../src/match.ts";
import { createLocalTables, createMatchmaker } from "../src/matchmaking.ts";
import { createRollback, createTableRollback } from "../src/rollback.ts";

const rules = {
    initial: [0, 0],
    isState: (s) =>
        Array.isArray(s) && s.length === 2 && s.every(Number.isSafeInteger),
    maxInput: 3,
    step: ([x, y], [dx, dy]) => [x + dx, y + dy],
};
const idle = () => 0;
const options = {
    ...rules,
    players: ["a", "b"],
    self: "b",
    round: "r",
    authority: () => "a",
    channel: { state() {}, event() {} },
};
function packet(at, value, from = "a", round = "r") {
    return {
        from,
        kind: Array.isArray(value) ? "state" : "event",
        seq: 1,
        data: ["rb1", round, at, value],
    };
}

test("sample instantly at a fixed rate and replay late inputs once without re-sampling", () => {
    const game = createRollback(options);
    const sampled = [];
    const sample = (t) => (sampled.push(t), 1);
    game.update(1 / 120, sample);
    assert.equal(game.tick, 0);
    assert.deepEqual(game.update(1 / 120, sample), [0, 1]);
    game.update(4 / 60, sample);
    assert.ok(game.receive(packet(4, [1, 0])));
    assert.ok(game.receive(packet(2, [2, 3])));
    assert.equal(game.receive(packet(4, [3, 3, 3, 3])), false);
    assert.deepEqual(game.update(0, sample), [6, 5]);
    assert.deepEqual(sampled, [1, 2, 3, 4, 5]);
    assert.equal(game.stats.rollbacks, 1);
    assert.equal(game.stats.replayed, 5);
    game.update(30, idle);
    assert.equal(game.tick, 11, "bound long-frame catch-up");
});

test("a held input expires and a late identical sample extends its lifetime", () => {
    const game = createRollback(options);
    game.receive(packet(1, [1]));
    for (let i = 0; i < 18; i++) game.update(1 / 60, idle);
    assert.equal(game.state[0], 15);
    game.receive(packet(8, [1]));
    assert.equal(game.update(0, idle)[0], 18);
    for (let i = 0; i < 10; i++) game.update(1 / 60, idle);
    assert.equal(game.state[0], 22);
});

test("reject invalid, stale, spoofed and oversized data before changing history", () => {
    const game = createRollback(options);
    for (let i = 0; i < 130; i++) game.update(1 / 60, idle);
    for (const bad of [
        packet(130, [1], "spectator"),
        packet(130, [1], "b"),
        packet(130, [1], "a", "other"),
        packet(130, [1, Infinity]),
        packet(130, [1, -1]),
        packet(130, [1, 4]),
        packet(130, [1.1]),
        packet(130, []),
        packet(130, Array(13).fill(1)),
        packet(115, [1]),
        packet(146, [1]),
        packet(131, "[1,2]"),
        packet(10, "[1,2]"),
        packet(110, "[1,2]", "b"),
        packet(110, "[null,2]"),
        packet(110, "[1,2"),
        packet(110, "[1,2] "),
        packet(110, "[1e999,2]"),
        packet(110, " ".repeat(1200) + "[1,2]"),
    ])
        assert.equal(game.receive(bad), false);
    assert.deepEqual(game.update(0, idle), [0, 0]);
    assert.throws(() => game.update(1 / 60, () => 4), /INPUT_INVALID/);
    assert.throws(
        () => createRollback({ ...options, initial: "x".repeat(1200) }),
        /STATE_SIZE/
    );
});

test("only the current host can repair a checkpoint, preserving newer local input", () => {
    let host = "a";
    const game = createRollback({
        ...options,
        players: ["a", "b", "c"],
        authority: () => host,
    });
    game.update(0.1, () => 1);
    assert.ok(game.receive(packet(3, "[2,3]")));
    host = "c";
    assert.deepEqual(game.update(0, idle), [0, 6]);
    assert.equal(game.receive(packet(3, "[2,3]")), false);
    assert.ok(game.receive(packet(3, "[2,3]", "c")));
    assert.deepEqual(game.update(0, idle), [2, 6]);
    assert.equal(game.stats.corrections, 1);
    assert.equal(game.receive(packet(3, "[4,5]", "c")), false);
    assert.equal(game.receive(packet(3, [1])), false);
    assert.ok(game.receive(packet(5, "[2,5]", "c")));
    game.update(0, idle);
    assert.equal(game.stats.verified, 1);
});

for (const hz of [60, 120])
    test(`${hz} Hz converges despite dropped, delayed and reordered packets`, () => {
        let time = 0;
        const queue = [];
        function side(self) {
            const channel = createMatchChannel({
                now: () => time,
                post(data) {
                    assert.ok(packetBytes(data) <= MATCH_MAX_BYTES);
                    if (data[1] === 0 && data[0] % 4 === 0) return;
                    queue.push({
                        from: self,
                        data,
                        due: time + (data[0] % 3 === 0 ? 70 : 20),
                    });
                },
            });
            return {
                channel,
                game: createRollback({ ...options, self, channel, hz }),
            };
        }
        const a = side("a"),
            b = side("b");
        const expected = [0, 0];
        for (let frame = 1; frame <= 300; frame++) {
            time = (frame * 1000) / 60;
            for (let i = queue.length - 1; i >= 0; i--) {
                if (queue[i].due > time) continue;
                const [{ from, data }] = queue.splice(i, 1);
                const other = from === "a" ? b : a;
                const packet = other.channel.receive(from, data);
                if (packet) other.game.receive(packet);
            }
            for (const [i, { channel, game }] of [a, b].entries()) {
                game.update(1 / 60, (t) => {
                    const input = t < hz * 4 ? (t + i) % 4 : 0;
                    expected[i] += input;
                    return input;
                });
                channel.pump();
            }
        }
        for (const { game, channel } of [a, b]) {
            assert.equal(game.tick, hz * 5);
            assert.deepEqual(game.state, expected);
            assert.ok(game.stats.rollbacks > 0);
            assert.equal(channel.stats.dropped, 0);
            assert.ok(channel.stats.stale > 0);
        }
        assert.ok(b.game.stats.verified > 0);
        assert.equal(b.game.stats.corrections, 0);
    });

test("a real matchmaker supplies seats, pacing, authority and subscription cleanup", () => {
    let time = 1000;
    const now = () => time;
    const room = createLocalTables(now);
    const a = createMatchmaker({ now, max: 2, transport: room.connect("A") });
    const b = createMatchmaker({ now, max: 2, transport: room.connect("B") });
    a.join();
    b.join();
    a.start();
    const first = createTableRollback(a, rules);
    const second = createTableRollback(b, rules);
    for (let i = 0; i < 120; i++) {
        time += 1000 / 60;
        first.update(1 / 60, () => 1);
        second.update(1 / 60, () => 2);
        a.update();
        b.update();
    }
    assert.deepEqual(first.state, [120, 240]);
    assert.deepEqual(first.state, second.state);
    assert.ok(second.stats.verified > 0);
    second.dispose();
    a.channel.state(null);
    a.channel.flush();
    assert.equal(second.stats.rejected, 0);
    first.dispose();
    a.dispose();
    b.dispose();
});

test("a returning player keeps the original seats after the first member leaves", () => {
    let time = 1000;
    const now = () => time;
    const room = createLocalTables(now);
    const a = createMatchmaker({ now, transport: room.connect("A", "a") });
    const b = createMatchmaker({ now, transport: room.connect("B", "b") });
    const transport = room.connect("C", "c");
    const c = createMatchmaker({ now, transport });
    a.join();
    b.join();
    c.join();
    a.start();
    const players = c.state.members.map((m) => m.id);
    const race = {
        ...rules,
        initial: [0, 0, 0],
        isState: (s) => Array.isArray(s) && s.length === 3,
        step: (s, inputs) => s.map((x, i) => x + inputs[i]),
    };
    const host = createTableRollback(b, race);
    a.leave();
    room.disconnect(transport);
    time += 100;
    host.update(0.1, idle);
    const back = createMatchmaker({ now, transport: room.connect("C", "c") });
    assert.deepEqual(
        back.state.members.map((m) => m.id),
        ["b", "c"]
    );
    assert.throws(() => createTableRollback(back, race), /PLAYERS_REQUIRED/);
    for (const bad of [
        ["a", "c"],
        ["c", "b"],
    ])
        assert.throws(
            () => createTableRollback(back, { ...race, players: bad }),
            /PLAYERS_INVALID/
        );
    const guest = createTableRollback(back, { ...race, players });
    assert.equal(guest.tick, host.tick);
    host.update(1 / 60, () => 1);
    guest.update(1 / 60, () => 2);
    back.channel.flush();
    b.channel.flush();
    assert.deepEqual(host.update(0, idle), [0, 1, 2]);
    assert.deepEqual(guest.update(0, idle), host.state);
    guest.dispose();
    host.dispose();
    for (const table of [a, b, c, back]) table.dispose();
});

test("input spanning a rejoin predicts the same buttons before and after stepping", () => {
    for (const batch of [packet(101, [1, 1]), packet(100, [1])]) {
        const early = createRollback({ ...options, startTick: 100 });
        const late = createRollback({ ...options, startTick: 100 });
        assert.ok(early.receive(batch));
        assert.deepEqual(early.update(2 / 60, idle), [2, 0]);
        late.update(2 / 60, idle);
        assert.ok(late.receive(batch));
        assert.deepEqual(late.update(0, idle), early.state);
        assert.equal(late.stats.replayed, 2);
    }
});

test("a rejoin starts from a host checkpoint even with no earlier local history", () => {
    const game = createRollback({ ...options, startTick: 1000 });
    assert.equal(game.checkpoint, null);
    assert.equal(game.receive(packet(880, "[7,8]")), false);
    game.update(1 / 60, () => 3);
    assert.equal(game.receive(packet(990, "[7,8]")), true);
    assert.deepEqual(game.update(0, idle), [7, 11]);
    assert.deepEqual(game.checkpoint, { tick: 990, state: [7, 8] });
    game.checkpoint.state[0] = 999;
    assert.equal(game.checkpoint.state[0], 7);
    assert.equal(game.stats.replayed, 11);
});

test("the host publishes only positions outside the rollback window", () => {
    const game = createRollback({ ...options, self: "a" });
    for (let i = 0; i < 44; i++) game.update(1 / 60, () => 1);
    assert.equal(game.checkpoint, null);
    assert.ok(game.receive(packet(30, [1], "b")));
    game.update(1 / 60, () => 1);
    assert.deepEqual(game.checkpoint, { tick: 30, state: [30, 1] });
    assert.equal(game.receive(packet(30, [2], "b")), false);
    assert.deepEqual(game.state, [45, 15]);
});
