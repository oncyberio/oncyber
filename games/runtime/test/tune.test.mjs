import assert from "node:assert/strict";
import test from "node:test";
import { sportsExperiment, tune, verifySchedule } from "../bench/tune.ts";
import { createInputSchedule } from "../src/inputSchedule.ts";
import {
    createMatchChannel,
    MATCH_MAX_BYTES,
    packetBytes,
} from "../src/match.ts";
import { createRollback } from "../src/rollback.ts";

const small = { seed: 1, sessions: 1, generations: 1, holdout: 1 };
const policy = { hz: 60, heartbeat: 6, burst: 1, tail: 1 };
function counter(hz, length = hz) {
    return {
        name: "counter",
        rules: {
            hz,
            maxInput: 3,
            initial: [0, 0],
            isState: (s) => Array.isArray(s) && s.every(Number.isSafeInteger),
            step: ([a, b], [x, y]) => [a + x, b + y],
        },
        inputs: () =>
            Array.from({ length }, (_, i) => [
                Number(i >= hz / 4),
                i > hz / 2 ? 2 : 0,
            ]),
    };
}
const id = ({ heartbeat, burst, tail, fullWindow }) =>
    [heartbeat, burst, tail].join("/") + (fullWindow ? "/wide" : "");

test("reject unsafe rates, schedules, search bounds and button tapes", () => {
    const game = counter(60);
    for (const schedule of [
        null,
        {},
        { ...policy, hz: 120 },
        { ...policy, heartbeat: 0 },
        { ...policy, heartbeat: 7 },
        { ...policy, burst: 1.5 },
        { ...policy, burst: 13 },
        { ...policy, tail: NaN },
        { ...policy, tail: 0 },
        { ...policy, tail: 13 },
        { ...policy, fullWindow: "true" },
        { ...policy, fullWindow: null },
    ])
        assert.throws(
            () => createInputSchedule(schedule, 60),
            /SCHEDULE_INVALID/
        );
    for (const option of [
        { sessions: 0 },
        { sessions: 100001 },
        { seed: -1 },
        { seed: 0x40000000 },
        { holdout: 2001 },
        { generations: 9 },
        { sessions: Infinity },
        { holdout: 1.5 },
    ])
        assert.throws(
            () => tune(game, { ...small, ...option }),
            /out of range/
        );
    for (const fullWindow of [1, null, "false"])
        assert.throws(
            () => tune(game, { ...small, fullWindow }),
            /history mode/
        );
    assert.throws(() => tune(counter(90), small), /60 or 120/);
    assert.throws(() => sportsExperiment("unknown"), /Unknown sport/);
    for (const length of [59, 1801])
        assert.throws(() => tune(counter(60, length), small), /out of range/);
    for (const pair of [[1], [1, 0, 2], [-1, 0], [0, 4], [1.2, 1], [NaN, 0]]) {
        const inputs = () => Array(60).fill(pair);
        assert.throws(
            () => tune({ ...game, inputs }, small),
            /Two inputs|out of range/
        );
    }
});

test("repeat a change through the history window, then trim stable batches", () => {
    const next = createInputSchedule(
        { ...policy, heartbeat: 4, burst: 2, tail: 5 },
        60
    );
    const widths = Array.from({ length: 15 }, (_, i) =>
        next(i + 1, i === 14 ? 0 : 1, true)
    );
    // Tick 6 and 10 still carry the first press. By tick 14 only the tail is needed.
    assert.deepEqual(widths, [12, 12, 0, 0, 0, 6, 0, 0, 0, 10, 0, 0, 0, 5, 12]);
});

for (const hz of [60, 120]) {
    test(`${hz} Hz sends a press and release inside one catch-up frame`, () => {
        const sent = [];
        const sampled = [];
        const game = createRollback({
            ...counter(hz).rules,
            schedule: { ...policy, hz, heartbeat: hz / 10 },
            players: ["a", "b"],
            self: "a",
            round: "trial",
            authority: () => "a",
            channel: { state: (data) => sent.push(data), event: assert.fail },
        });
        const sample = (tick) => {
            sampled.push(tick);
            return tick === 2 ? 3 : 0;
        };
        game.update(1 / hz, sample);
        // Same end state as the previous packet, before the next heartbeat.
        game.update(3 / hz, sample);
        // Reconciling a late remote input cannot consume another local
        // sample, advance the schedule or duplicate the queued packet.
        assert.ok(
            game.receive({
                kind: "state",
                from: "b",
                seq: 1,
                data: ["rb1", "trial", 2, [1]],
            })
        );
        game.update(0, assert.fail);
        assert.equal(game.stats.replayed, 3);
        game.update(1 / hz, sample);
        assert.deepEqual(sampled, [1, 2, 3, 4, 5]);
        assert.deepEqual(game.state, [3, 4]);
        assert.deepEqual(sent, [
            ["rb1", "trial", 1, [0]],
            ["rb1", "trial", 4, [0, 3, 0, 0]],
        ]);
    });

    test(`${hz} Hz flushes partial sessions and agrees with real channel pacing`, () => {
        // These tapes formerly ended exactly when a checkpoint was being
        // queued or delivered. At 120 Hz include the odd half-frame too.
        for (const length of hz === 60 ? [105, 108] : [210, 211, 216, 217]) {
            const game = counter(hz, length);
            const result = tune(game, small);
            assert.equal(result.gates.reference, true);
            assert.equal(result.gates.sample, false);
            assert.equal(result.recommendation, null);
            const winner = result.candidates.find(
                (c) => id(c.schedule) === result.winners.at(-1)
            );
            for (const [row, schedule] of [
                [result.control, undefined],
                [result.finalist, winner.schedule],
            ]) {
                assert.equal(row.confirmed, row.received);
                assert.ok(row.received >= 5);
                assert.equal(row.timing.frames, length * 2);
                assert.equal(row.timing.errors, 0);
                assert.equal(row.timing.late, 0);
                const observed = sendTrial(game, schedule);
                assert.equal(row.packets, observed.packets);
                assert.equal(row.bytes, observed.bytes);
                assert.equal(row.timing.p50, observed.delays[0]);
                assert.equal(row.timing.p95, observed.delays[1]);
            }
        }
    });
}

// Seed 1's validation link delivers each packet one render frame later.
// Observe the two presses at the actual SDK post boundary, independently
// of the optimizer's simulated arrival queues and input reconstruction.
function sendTrial(game, schedule) {
    const hz = game.rules.hz;
    const hop = hz / 60;
    const tape = game.inputs();
    const delays = [];
    let bytes = 0,
        packets = 0;
    const players = ["host", "guest"];
    for (const [i, self] of players.entries()) {
        let tick = 0;
        const press = tape.findIndex((pair) => pair[i]) + 1;
        let seen = false;
        const channel = createMatchChannel({
            now: () => ((tick / hop - 1) * 1000) / 60,
            post(data) {
                if (data[1]) return;
                bytes += JSON.stringify(data).length;
                packets++;
                const [, , end, batch] = data[2];
                const start = end - batch.length + 1;
                if (!seen && batch[press - start]) {
                    seen = true;
                    delays.push(tick + hop - press);
                }
            },
        });
        const runtime = createRollback({
            ...game.rules,
            players,
            self,
            round: "trial",
            schedule,
            channel,
            authority: () => players[0],
        });
        for (tick = hop; tick <= tape.length; tick += hop) {
            runtime.update(1 / 60, (t) => tape[t - 1][i]);
            channel.pump();
        }
    }
    assert.equal(delays.length, 2);
    return { bytes, packets, delays: delays.sort((a, b) => a - b) };
}

test("a second arrival in one frame cannot erase the first packet's press", () => {
    // Seed 571 drops sends 37, 39 and 42. The tick-44 packet (ticks
    // 36..44) and the tick-48 packet (45..48) both arrive at tick 50.
    // The channel accepts them in send order, so tick 36 is recovered.
    const game = counter(60);
    game.inputs = () =>
        Array.from({ length: 60 }, (_, i) => [Number(i >= 35), 0]);
    const report = tune(game, { ...small, seed: 571 });
    const { training } = report.candidates.find(
        (c) => id(c.schedule) === "1/4/4"
    );
    assert.equal(training.changes, 1);
    assert.equal(training.errors, 0);
    assert.equal(training.late, 0);
    assert.equal(training.p99, 50 - 36);
});

test("generate each seed once and isolate selection from validation controls", () => {
    const options = { sessions: 4, generations: 3, holdout: 2, seed: 19 };
    const game = counter(60);
    const seeds = [];
    const report = tune(
        {
            ...game,
            inputs(seed) {
                seeds.push(seed);
                return game.inputs(seed);
            },
        },
        options
    );
    assert.deepEqual(seeds, [
        19,
        20,
        21,
        22,
        report.testSeed,
        report.testSeed + 1,
    ]);
    assert.ok(report.testSeed > 22);
    assert.equal(report.distinctSeeds, 4);
    assert.equal(report.fullMatches, 4);
    assert.equal(report.simulatedTraces, report.candidates.length * 4);
    const seen = new Map();
    for (const candidate of report.candidates) {
        const key = id(candidate.schedule);
        assert.equal(seen.has(key), false);
        for (const parent of candidate.parents)
            assert.ok(seen.get(parent) < candidate.generation);
        seen.set(key, candidate.generation);
    }
    assert.ok(report.candidates.some((c) => c.parents.length === 2));
    assert.deepEqual(tune(game, options), report);
    const idle = tune(
        {
            ...game,
            inputs: (seed) =>
                seed >= report.testSeed
                    ? Array(60).fill([0, 0])
                    : game.inputs(seed),
        },
        options
    );
    assert.deepEqual(idle.candidates, report.candidates);
    assert.deepEqual(idle.winners, report.winners);
    assert.equal(idle.finalist.timing.changes, 0);
    assert.equal(idle.finalist.timing.p95, null);
    assert.equal(idle.gates.timing, false);
    assert.equal(idle.recommendation, null);
});

test("saving bytes cannot outweigh slower held-out inputs", () => {
    const options = { sessions: 16, holdout: 10, generations: 2, seed: 173 };
    const rejected = tune(counter(60), options);
    assert.ok(
        rejected.gates.sample &&
            rejected.gates.reference &&
            rejected.gates.bytes
    );
    assert.ok(rejected.finalist.timing.p99 > rejected.control.timing.p99);
    assert.equal(rejected.gates.timing, false);
    assert.equal(rejected.recommendation, null);
    const accepted = tune(counter(120), options);
    assert.ok(Object.values(accepted.gates).every(Boolean));
    assert.equal(id(accepted.recommendation), accepted.winners.at(-1));
    assert.ok(accepted.finalist.bytes < accepted.control.bytes);
    assert.equal(accepted.finalist.timing.errors, 0);
    assert.ok(accepted.control.timing.dropped > 0);
});

test("reject divergence from the offline game even with clean transport", () => {
    const game = counter(60);
    let calls = 0;
    game.rules.step = () => [++calls, 0];
    const report = tune(game, small);
    assert.equal(report.gates.reference, false);
    assert.equal(report.control.failed, 1);
    assert.equal(report.finalist.failed, 1);
    assert.equal(report.recommendation, null);
});

test("both built-in sports feed repeatable seeded controls to SDK replays", () => {
    for (const [name, hz] of [
        ["football", 60],
        ["basketball", 120],
    ]) {
        const game = sportsExperiment(name, hz);
        assert.deepEqual(game.inputs(7), game.inputs(7));
        assert.notDeepEqual(game.inputs(7), game.inputs(8));
        const report = tune(game, small);
        assert.equal(report.gates.reference, true);
        assert.equal(report.control.timing.frames, 6 * hz);
        assert.equal(
            report.control.timing.changes,
            report.finalist.timing.changes
        );
        assert.ok(report.control.replayed > 0);
    }
});

test("a lost one-tick tap fails validation even after a checkpoint repair", () => {
    const game = counter(60);
    game.inputs = (seed) =>
        Array.from({ length: 60 + (seed % 60) }, (_, tick) => [
            (tick + seed) % 3,
            Number(tick % 53 === 0),
        ]);
    // Reusing a position object must not change the other peer or the oracle.
    game.rules.step = (state, [a, b]) => {
        state[0] += a;
        state[1] += b;
        return state;
    };
    const report = tune(game, { ...small, seed: 24 });
    assert.deepEqual(game.rules.initial, [0, 0]);
    assert.equal(report.gates.training, true);
    assert.equal(report.control.failed, 0);
    assert.equal(report.finalist.failed, 1);
    assert.equal(report.finalist.timing.late, 1);
    assert.equal(report.finalist.timing.p99, null);
    assert.equal(report.gates.reference, false);
    assert.equal(report.gates.repairs, false);
    assert.equal(report.recommendation, null);
});

function peer(hz, options = {}) {
    return createRollback({
        ...counter(hz).rules,
        players: ["host", "guest"],
        self: "guest",
        authority: () => "host",
        round: "trial",
        channel: { state() {}, event: assert.fail },
        ...options,
    });
}

function fromHost(at, value, tag = "rb1") {
    return {
        from: "host",
        kind: Array.isArray(value) ? "state" : "event",
        seq: 1,
        data: [tag, "trial", at, value],
    };
}

for (const hz of [60, 120]) {
    const width = hz / 4;
    const repeat = hz / 5;
    const schedule = { ...policy, hz, fullWindow: true, heartbeat: 1 };

    test(`${hz} Hz gives only a timely packet's prefix 50 ms extra`, () => {
        const grace = hz / 20;
        const boundary = hz / 2 + 2 * grace;
        for (const fullWindow of [false, true]) {
            const game = peer(hz, { schedule: { ...schedule, fullWindow } });
            for (let t = 0; t < boundary + width; t++)
                game.update(1 / hz, () => 0);
            // Neither mode extends the deadline on the packet itself.
            assert.equal(game.receive(fromHost(boundary, [3])), false);
            // The 3 is exactly on the extended cutoff and must be ignored.
            // The next sample is the oldest tick that can be recovered.
            const input = fromHost(boundary + 1, [
                3,
                1,
                ...Array(grace).fill(0),
            ]);
            assert.ok(game.receive(input));
            assert.equal(game.receive(input), false);
            game.update(0, assert.fail);
            assert.deepEqual(game.state, [fullWindow ? 1 : 0, 0]);
            assert.equal(game.stats.replayed, fullWindow ? width + grace : 0);
        }
    });

    test(`${hz} Hz freezes a checkpoint even while its event is in flight`, () => {
        const at = hz / 2;
        const publish = at + width;
        // The packet includes ticks at-1, at, at+1 and at+2. The first
        // two inputs may affect the checkpoint only before publication.
        for (const arrival of [publish - 1, publish, publish + 1]) {
            const events = [];
            const authority = peer(hz, {
                schedule,
                authority: () => "guest",
                channel: { state() {}, event: (data) => events.push(data) },
            });
            const observer = peer(hz, { schedule });
            for (const game of [authority, observer]) {
                for (let t = 0; t < arrival; t++) game.update(1 / hz, () => 0);
                assert.ok(game.receive(fromHost(at + 2, [2, 3, 1, 0])));
                game.update(arrival < publish ? 1 / hz : 0, () => 0);
                assert.deepEqual(game.state, [arrival < publish ? 6 : 1, 0]);
            }
            const checkpoint = [arrival < publish ? 5 : 0, 0];
            assert.deepEqual(events, [
                ["rb1", "trial", at, JSON.stringify(checkpoint)],
            ]);
            assert.equal(observer.checkpoint, null);
            assert.ok(observer.receive(fromHost(at, events[0][3])));
            observer.update(0, assert.fail);
            assert.equal(observer.stats.verified, 1);
            assert.equal(observer.stats.corrections, 0);
            assert.deepEqual(observer.checkpoint, authority.checkpoint);
        }
    });

    test(`${hz} Hz retains every change until the exact quarter-second boundary`, () => {
        const next = createInputSchedule(schedule, hz);
        next(1, 0, true);
        for (let tick = 2; tick <= width; tick++)
            assert.equal(next(tick, 0, true), tick);
        assert.equal(next(width + 1, 0, true), 1);
        assert.equal(next(width + 2, 1, false), 0);
        assert.equal(next(width + 3, 0, false), 0);
        assert.equal(next(width + 4, 0, true), 3);
    });

    test(`${hz} Hz only opted-in rb1 peers accept wider input batches`, () => {
        const maxInput = 0xffffffff;
        const sent = [];
        const sender = peer(hz, {
            maxInput,
            schedule,
            self: "host",
            channel: { state: (data) => sent.push(data), event: assert.fail },
        });
        for (let tick = 1; tick <= width; tick++)
            sender.update(1 / hz, () => maxInput);
        const batch = Array(width).fill(maxInput);
        const packet = fromHost(width, batch);
        assert.deepEqual(sent.at(-1), packet.data);
        assert.ok(
            packetBytes([Number.MAX_SAFE_INTEGER, 0, packet.data]) <=
                MATCH_MAX_BYTES
        );
        const short = fromHost(width, Array(repeat).fill(1));
        for (const mode of [undefined, { ...schedule, fullWindow: false }]) {
            const legacy = peer(hz, { maxInput, schedule: mode });
            assert.equal(legacy.receive(packet), false);
            assert.equal(legacy.receive(short), true);
        }

        const guest = peer(hz, { maxInput, schedule });
        for (const bad of [
            fromHost(width, batch, "rb2"),
            fromHost(width + 1, batch),
            fromHost(width, [...batch, 1]),
            fromHost(width, [maxInput + 1]),
            fromHost(width, []),
        ])
            assert.equal(guest.receive(bad), false);
        // The longer packet may only fill gaps in the first received batch.
        assert.equal(guest.receive(short), true);
        assert.equal(guest.receive(packet), true);
        assert.equal(guest.receive(packet), false);
        for (let t = 1; t <= width; t++) guest.update(1 / hz, () => 0);
        assert.deepEqual(guest.state, [
            maxInput * (width - repeat) + repeat,
            0,
        ]);
        // The tick itself is admissible. Enforce the negotiated width
        // independently of the rule against sending pre-match samples.
        assert.equal(guest.receive(fromHost(width * 2, [...batch, 1])), false);
        assert.ok(guest.receive(fromHost(width * 2, batch)));
    });

    test(`${hz} Hz wraps history repeatedly while preserving replay and future samples`, () => {
        const game = peer(hz, { schedule });
        const history = hz * 2;
        const end = 3 * (history + 2 * width);
        const checkpoint = end - history + 1;
        // The second press is held through precisely the first replayed step.
        const lastPress = checkpoint + 2 - width;
        for (let tick = 1; tick <= end; tick++) {
            if (tick === 1 || tick === lastPress)
                assert.ok(game.receive(fromHost(tick, [2])));
            game.update(1 / hz, () => 1);
        }
        assert.deepEqual(game.state, [4 * width, end]);
        assert.equal(game.receive(fromHost(end - width, [3])), false);
        assert.ok(game.receive(fromHost(end - width + 1, [2])));
        assert.equal(game.receive(fromHost(end - width + 1, [3])), false);
        assert.ok(game.receive(fromHost(end + width, [3])));
        assert.equal(game.receive(fromHost(end + width + 1, [3])), false);
        assert.equal(game.receive(fromHost(checkpoint - 1, "[0,0]")), false);
        assert.ok(game.receive(fromHost(checkpoint, "[100,200]")));
        game.update(0, assert.fail);
        assert.deepEqual(game.checkpoint, {
            tick: checkpoint,
            state: [100, 200],
        });
        assert.deepEqual(game.state, [102 + 2 * width, 200 + history - 1]);
        game.update(1 / hz, () => 1);
        assert.equal(game.checkpoint, null);
        for (let i = 1; i < width; i++) game.update(1 / hz, () => 1);
        assert.deepEqual(game.state, [
            105 + 2 * width,
            200 + history - 1 + width,
        ]);
    });
}

test("checkpoint size includes the escaped position and maximum envelope", () => {
    const round = "x".repeat(96);
    const size = (value) =>
        packetBytes([
            Number.MAX_SAFE_INTEGER,
            1,
            ["rb1", round, 0x7fffffff, JSON.stringify(value)],
        ]);
    const prefix = '"\\\n😀'.repeat(35);
    const initial = prefix + "x".repeat(MATCH_MAX_BYTES - size(prefix));
    const options = { round, initial, isState: (s) => typeof s === "string" };
    assert.equal(size(initial), MATCH_MAX_BYTES);
    assert.doesNotThrow(() => peer(60, options));
    assert.throws(
        () => peer(60, { ...options, initial: initial + "x" }),
        /STATE_SIZE/
    );
});

test("wider football training history recovers the edge lost by the control", () => {
    const report = tune(sportsExperiment("football", 60), {
        ...small,
        seed: 21004079,
        fullWindow: true,
    });
    const [baseline, ...contenders] = report.candidates;
    assert.ok(!baseline.schedule.fullWindow);
    assert.equal(baseline.training.late, 1);
    assert.equal(baseline.training.errors, 1);
    assert.ok(contenders.every((c) => c.schedule.fullWindow));
    const winner = contenders.find(
        (c) => id(c.schedule) === report.winners.at(-1)
    );
    assert.equal(winner.training.late, 0);
    assert.equal(winner.training.errors, 0);
});

test("separate football validation confirms recovery while reporting byte cost", () => {
    const report = tune(sportsExperiment("football", 60), {
        ...small,
        seed: 21000284,
        sessions: 16,
        fullWindow: true,
    });
    assert.equal(report.testSeed, 1094742108);
    assert.equal(report.control.timing.late, 1);
    assert.equal(report.control.repairs, 1);
    assert.equal(report.finalist.failed, 0);
    assert.equal(report.finalist.repairs, 0);
    assert.equal(report.finalist.timing.late, 0);
    assert.equal(report.finalist.timing.errors, 0);
    assert.ok(report.finalist.bytes > report.control.bytes);
    assert.equal(report.gates.bytes, false);
    assert.equal(report.recommendation, null);
});

test("a frozen football schedule recovers the guest press on seed 2492920292", () => {
    const game = sportsExperiment("football", 60);
    const schedule = {
        hz: 60,
        heartbeat: 3,
        burst: 4,
        tail: 2,
        fullWindow: true,
    };
    const report = {
        version: 1,
        game: game.name,
        hz: 60,
        fullWindow: true,
        sessions: 16,
        gates: {
            training: true,
            reference: true,
            timing: true,
            repairs: true,
            bytes: true,
            sample: true,
        },
        recommendation: schedule,
        candidates: [{ schedule }],
        winners: [id(schedule)],
    };
    const options = { seed: 77001188, holdout: 10 };
    for (const invalid of [
        { candidates: [] },
        { gates: { ...report.gates, timing: false } },
        { fullWindow: false },
        { winners: ["3/4/2"] },
    ])
        assert.throws(
            () => verifySchedule(game, { ...report, ...invalid }, options),
            /accepted search report/
        );
    const result = verifySchedule(game, report, options);
    assert.equal(result.testSeed, 2492920292);
    assert.deepEqual(result.selected, schedule);
    assert.equal(result.simulatedTraces, 0);
    assert.equal(result.fullMatches, 20);
    assert.deepEqual(result.finalist.failures, []);
    assert.equal(result.finalist.timing.late, 0);
    assert.equal(result.finalist.timing.errors, 0);
    assert.equal(result.finalist.repairs, 0);
    assert.equal(result.gates.bytes, false);
    assert.equal(result.recommendation, null);
});

test("a one-step tap gets a final send before it exits the recovery window", () => {
    for (const hz of [60, 120]) {
        const next = createInputSchedule(
            { hz, heartbeat: hz / 10, burst: 1, tail: 1, fullWindow: true },
            hz
        );
        const tap = 20;
        const last = tap + hz / 4 - 2;
        let width = 0;
        for (let t = 1; t <= last; t++)
            width = next(t, Number(t === tap), t % (hz / 60) === 0);
        assert.ok(width >= last - tap + 1);
    }
});
