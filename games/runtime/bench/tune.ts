// Reproducible local search. The fast pass compares every recovered input
// with an offline tape. Only one finalist sees the independent SDK trials.
import {
    createInputSchedule,
    inputCutoff,
    type InputSchedule,
} from "../src/inputSchedule.ts";
import { createMatchChannel } from "../src/match.ts";
import { createRollback, type RollbackRules } from "../src/rollback.ts";
import { fixture, type Sport } from "./fixtures.ts";

type Buttons = readonly [number, number];
export interface Experiment<State> {
    name: string;
    rules: RollbackRules<State>;
    /** One pair per fixed step, starting at tick one. */
    inputs(seed: number): readonly Buttons[];
}
export interface SearchOptions {
    seed?: number;
    sessions?: number;
    generations?: number;
    holdout?: number;
    fullWindow?: boolean;
    regressions?: PreviousRun[];
}
type PriorArm = { matches: number; failures: { seed: number }[] };
interface PreviousRun {
    version: number;
    game: string;
    hz: number;
    testSeed: number;
    control: PriorArm;
    finalist: PriorArm;
}

// Only prior verification reports can become regression inputs. Keep
// their complete seed ranges out of this winner's independent replay.
function regressionSet(game: string, hz: number, prior?: PreviousRun[]) {
    const seeds = new Set<number>();
    const excluded: { start: number; end: number }[] = [];
    if (prior !== undefined) {
        if (!Array.isArray(prior))
            throw new Error("Expected verification reports");
        bounded(prior.length, 1, 16);
        for (const run of prior) {
            if (
                run?.version !== 1 ||
                run.game !== game ||
                run.hz !== hz ||
                !run.control ||
                !run.finalist ||
                run.control.matches !== run.finalist.matches
            )
                throw new Error(
                    "Expected verification reports for this game and rate"
                );
            const start = bounded(run.testSeed, 0x90000001, 0xcfffffff);
            const end = start + bounded(run.control.matches, 10, 2000);
            excluded.push({ start, end });
            for (const arm of [run.control, run.finalist]) {
                if (!Array.isArray(arm.failures))
                    throw new Error("Missing failure list");
                bounded(arm.failures.length, 0, arm.matches);
                for (const record of arm.failures)
                    seeds.add(bounded(record.seed, start, end - 1));
            }
        }
        if (!seeds.size || seeds.size > 256)
            throw new Error("Supply between one and 256 distinct failures");
    }
    return { seeds: Array.from(seeds).sort((a, b) => a - b), excluded };
}
const players = ["host", "guest"];
const population = 7;
const bounded = (n: number, lo: number, hi: number) => {
    if (!Number.isSafeInteger(n) || n < lo || n > hi)
        throw new Error("Optimization parameter out of range");
    return n;
};
function random(seed: number) {
    return () => {
        let t = (seed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Vary pursuit, dead zones and shot timing against the synchronous rules.
// Use one tape for both peers even if their live predictions disagree.
export function sportsExperiment(sport: Sport, hz: 60 | 120 = 60) {
    if (sport !== "basketball" && sport !== "football")
        throw new Error("Unknown sport");
    const rules = fixture(sport, hz);
    return {
        name: sport,
        rules,
        inputs(seed: number) {
            const rng = random(seed);
            let state = rules.initial;
            const frames: [number, number][] = [];
            const period = 10 + Math.floor(rng() * 18);
            const radius = 50 + Math.floor(rng() * 100);
            const lag = Math.floor(rng() * 8);
            for (let t = 1; t <= 3 * hz; t++) {
                const pair: [number, number] = [0, 0];
                for (let i = 0; i < 2; i++) {
                    if (i && t <= lag) continue;
                    const [x, z] = state.players[i];
                    const held = state.owner === i;
                    const dx = (held ? (i ? -9000 : 9000) : state.x) - x;
                    const dz = (held ? 0 : state.z) - z;
                    const fire = held
                        ? Math.abs(dx) < 7200
                        : t % (period + i) === 0;
                    pair[i] =
                        (dx > radius ? 1 : dx < -radius ? 2 : 0) |
                        (dz > radius ? 4 : dz < -radius ? 8 : 0) |
                        (fire ? 16 : 0);
                    if (rng() < 0.018) pair[i] = rng() < 0.5 ? 4 : 8;
                }
                frames.push(pair);
                state = rules.step(state, pair, t);
            }
            return frames;
        },
    };
}

function makeTape<S>(game: Experiment<S>, seed: number, holdout: boolean) {
    const hz = game.rules.hz ?? 60;
    const controls = game.inputs(seed);
    bounded(controls.length, hz, 30 * hz);
    const length = controls.length;
    // End midway between checkpoint creation slots. Leave the last
    // queued reliable packet time to exit the pacer and reach the guest.
    const n = Math.ceil((length + hz) / (hz / 2)) * (hz / 2);
    const values = [new Uint32Array(n + 1), new Uint32Array(n + 1)];
    for (let i = 0; i < length; i++) {
        const pair = controls[i];
        if (!Array.isArray(pair) || pair.length !== 2)
            throw new Error("Two inputs required");
        for (let k = 0; k < 2; k++)
            values[k][i + 1] = bounded(pair[k], 0, game.rules.maxInput);
    }
    // Preserve each directed link's delay and loss trace across candidates.
    // Time is in simulation ticks. The last second flushes pending decisions.
    const rng = random(seed ^ 0x29bf4c98);
    const speed = hz / 60;
    const delays = [new Uint8Array(n + 1), new Uint8Array(n + 1)];
    const profile = seed % (holdout ? 5 : 4);
    for (let k = 0; k < 2; k++) {
        const burst = Math.floor(length * (0.2 + 0.5 * rng()));
        for (let t = 1; t <= n; t++) {
            const delay =
                profile === 0
                    ? 1
                    : profile === 1
                    ? 2 + Math.floor(2 * rng())
                    : profile === 4
                    ? k === 0
                        ? 1
                        : 5
                    : 2 + Math.floor(5 * rng());
            const drop =
                profile === 3
                    ? t >= burst && t < burst + (4 + ((seed >>> 2) % 4)) * speed
                    : rng() < [0, 0.02, 0.08, 0, 0.04][profile];
            delays[k][t] = t > length ? speed : drop ? 0 : delay * speed;
        }
    }
    return { seed, profile, length, values, delays, n, hz };
}
type Tape = ReturnType<typeof makeTape>;
function metrics() {
    return {
        packets: 0,
        bytes: 0,
        errors: 0,
        late: 0,
        changes: 0,
        dropped: 0,
        frames: 0,
        byDelay: new Uint32Array(40),
    };
}
type Metrics = ReturnType<typeof metrics>;
function summary(m: Metrics) {
    const percentile = (q: number) => {
        if (!m.changes) return null;
        let count = Math.ceil(m.changes * q);
        for (let i = 0; i < m.byDelay.length; i++)
            if ((count -= m.byDelay[i]) <= 0) return i;
        return null;
    };
    const { byDelay, ...counts } = m;
    return {
        ...counts,
        p50: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
    };
}

// Use the real SDK's coalescing, event priority and 30 Hz pacing. On this
// clock a receiver has stepped through tick t-1 at the start of t.
// A later state arriving first makes a reordered state obsolete.
function score(tape: Tape, policy: InputSchedule, out: Metrics) {
    const { hz, length, n, values, delays } = tape;
    const fpsStep = hz / 60;
    const window = hz / 4;
    const due = new Int32Array(n + window + 1);
    const lastDue = new Int32Array(n + window + 1);
    const next = new Int32Array(n + 1);
    const widths = new Uint8Array(n + 1);
    const first = new Int32Array(n + 1);
    for (let side = 0; side < 2; side++) {
        due.fill(0);
        next.fill(0);
        first.fill(0);
        const controls = values[side];
        const schedule = createInputSchedule(policy, hz);
        let tick = 0;
        const channel = createMatchChannel({
            now: () => ((tick / fpsStep - 1) * 1000) / 60,
            post(raw) {
                const packet = raw as [
                    number,
                    number,
                    [string, string, number, number[]]
                ];
                if (packet[1]) return;
                const at = packet[2][2];
                if (tick <= length) {
                    out.bytes += JSON.stringify(packet).length;
                    out.packets++;
                    if (!delays[side][tick]) out.dropped++;
                }
                if (!delays[side][tick]) return;
                const arrival = tick + delays[side][tick];
                if (arrival <= n) {
                    // Same-frame arrivals reach the SDK in send order.
                    // The earlier packet can cover an edge the later one lacks.
                    if (due[arrival]) next[lastDue[arrival]] = at;
                    else due[arrival] = at;
                    lastDue[arrival] = at;
                }
            },
        });
        for (tick = 1; tick <= n; tick++) {
            const end = tick % fpsStep === 0;
            const count = schedule(tick, controls[tick], end);
            if (!side && tick > window && (tick - window) % (hz / 2) === 0)
                channel.event(["rb1", "trial", tick - window, "{}"]);
            if (!end) continue;
            if (count) {
                const start = Math.max(1, tick - count + 1);
                widths[tick] = tick - start + 1;
                const batch = [];
                for (let t = start; t <= tick; t++) batch.push(controls[t]);
                channel.state(["rb1", "trial", tick, batch]);
            }
            channel.pump();
        }
        if (channel.stats.dropped) throw new Error("Unexpected SDK drop");
        let newest = 0;
        for (let arrival = 1; arrival <= n; arrival++) {
            for (let at = due[arrival]; at; at = next[at]) {
                if (at <= newest) continue;
                newest = at;
                const before = arrival - fpsStep;
                if (at <= before - window) continue;
                const cutoff = inputCutoff(before, hz, !!policy.fullWindow);
                for (
                    let t = Math.max(at - widths[at] + 1, cutoff + 1);
                    t <= at;
                    t++
                )
                    if (!first[t]) first[t] = arrival;
            }
        }
        let held = 0;
        for (let t = 1; t <= length; t++) {
            if (first[t]) held = t;
            const value = t - held < window ? controls[held] : 0;
            if (value !== controls[t]) out.errors++;
            if (controls[t] !== controls[t - 1]) {
                out.changes++;
                if (!first[t]) out.late++;
                else out.byDelay[first[t] - t]++;
            }
        }
        out.frames += length;
    }
}

function checkSdk<S>(
    game: Experiment<S>,
    tape: Tape,
    schedule?: InputSchedule
) {
    const { n, hz, values, delays, length } = tape;
    const hop = hz / 60;
    const initial = () => JSON.parse(JSON.stringify(game.rules.initial)) as S;
    // Make two independent state copies. Reuse of a mutable state in the
    // rules cannot modify the offline oracle or the other player's state.
    let expected = initial();
    const reference = [JSON.stringify(expected)];
    for (let t = 1; t <= n; t++) {
        expected = game.rules.step(expected, [values[0][t], values[1][t]], t);
        reference.push(JSON.stringify(expected));
    }
    const queues = players.map(() => new Map<number, unknown[]>());
    let confirmed = 0,
        wrong = 0,
        received = 0,
        sampled = 0,
        bytes = 0,
        packets = 0;
    let tick = 0;
    const peers = players.map((self, i) => {
        const channel = createMatchChannel({
            now: () => ((tick / hop - 1) * 1000) / 60,
            post(raw) {
                const data = raw as [
                    number,
                    number,
                    [string, string, number, string]
                ];
                const payload = JSON.stringify(data);
                if (data[1]) {
                    confirmed++;
                    if (i !== 0 || reference[data[2][2]] !== data[2][3])
                        wrong++;
                } else if (tick <= length) {
                    bytes += payload.length;
                    packets++;
                }
                const delay = data[1] ? 3 * hop : delays[i][tick];
                if (!delay) return;
                const at = tick + delay;
                const other = queues[1 - i];
                const queue = other.get(at) ?? [];
                queue.push(JSON.parse(payload));
                other.set(at, queue);
            },
        });
        const runtime = createRollback({
            ...game.rules,
            initial: initial(),
            schedule,
            players,
            self,
            round: "trial",
            authority: () => players[0],
            channel,
        });
        return { runtime, channel };
    });
    for (tick = hop; tick <= n; tick += hop) {
        for (let i = 0; i < 2; i++) {
            const { channel, runtime } = peers[i];
            for (const data of queues[i].get(tick) ?? []) {
                const packet = channel.receive(players[1 - i], data);
                if (packet) {
                    if (packet.kind === "event") received++;
                    runtime.receive(packet);
                }
            }
            runtime.update(1 / 60, (t) => {
                sampled++;
                return values[i][t];
            });
            channel.pump();
            const checkpoint = runtime.checkpoint;
            if (
                checkpoint &&
                JSON.stringify(checkpoint.state) !== reference[checkpoint.tick]
            )
                wrong++;
        }
    }
    const last = n - (n % hop);
    const checkTick =
        Math.floor((last - hz / 4 - 3 * hop) / (hz / 2)) * (hz / 2);
    for (const peer of peers) {
        if (
            peer.channel.stats.dropped ||
            peer.runtime.tick !== last ||
            JSON.stringify(peer.runtime.state) !== reference[last] ||
            (peer.runtime.checkpoint?.tick ?? 0) < checkTick
        )
            wrong++;
    }
    if (
        sampled !== 2 * last ||
        received !== checkTick / (hz / 2) ||
        confirmed !== Math.floor((last - hz / 4) / (hz / 2))
    )
        wrong++;
    return {
        wrong,
        confirmed,
        received,
        bytes,
        packets,
        repairs: peers[1].runtime.stats.corrections,
        replayed: peers.reduce((sum, p) => sum + p.runtime.stats.replayed, 0),
    };
}
function evaluate<S>(
    game: Experiment<S>,
    policy: InputSchedule | undefined,
    traces: Tape[]
) {
    const count = traces.length;
    const result = {
        matches: count,
        failed: 0,
        confirmed: 0,
        received: 0,
        bytes: 0,
        packets: 0,
        repairs: 0,
        replayed: 0,
    };
    const m = metrics();
    const failures: {
        seed: number;
        mismatches: number;
        late: number;
        errors: number;
    }[] = [];
    const hz = game.rules.hz ?? 60;
    for (const tape of traces) {
        const oldLate = m.late,
            oldErrors = m.errors;
        const test = checkSdk(game, tape, policy);
        if (test.wrong) result.failed++;
        for (const name of [
            "confirmed",
            "received",
            "bytes",
            "packets",
            "repairs",
            "replayed",
        ] as const)
            result[name] += test[name];
        score(
            tape,
            policy ?? { hz, heartbeat: 1, burst: hz / 5, tail: hz / 5 },
            m
        );
        if (test.wrong || oldLate !== m.late || oldErrors !== m.errors)
            failures.push({
                seed: tape.seed,
                mismatches: test.wrong,
                late: m.late - oldLate,
                errors: m.errors - oldErrors,
            });
    }
    if (result.packets !== m.packets || result.bytes !== m.bytes)
        throw new Error("Model and SDK packet streams disagree");
    return { ...result, timing: summary(m), failures };
}

const id = (p: InputSchedule) =>
    [p.heartbeat, p.burst, p.tail].join("/") + (p.fullWindow ? "/wide" : "");
type Candidate = {
    schedule: InputSchedule;
    training: ReturnType<typeof summary>;
    generation: number;
    parents: string[];
};
const noSlower = (a: Candidate["training"], b: Candidate["training"]) =>
    a.errors === 0 &&
    a.late === 0 &&
    a.p95 !== null &&
    b.p95 !== null &&
    a.p95 <= b.p95 &&
    a.p99 !== null &&
    b.p99 !== null &&
    a.p99 <= b.p99;
export function tune<S>(game: Experiment<S>, options: SearchOptions = {}) {
    const seed = bounded(options.seed ?? 173, 1, 0x3fffffff);
    const sessions = bounded(options.sessions ?? 64, 1, 100000);
    const generations = bounded(options.generations ?? 3, 1, 8);
    const holdout = bounded(options.holdout ?? 12, 1, 2000);
    const hz = game.rules.hz ?? 60;
    if (hz !== 60 && hz !== 120)
        throw new Error("Only 60 or 120 Hz is supported");
    const scale = hz / 60;
    const fullWindow =
        options.fullWindow === undefined ? false : options.fullWindow;
    if (typeof fullWindow !== "boolean")
        throw new Error("Invalid history mode");
    const rng = random(seed ^ 0xc59aaf);
    const all: Candidate[] = [];
    const seen = new Set<string>();
    const winners: string[] = [];
    // Store only bounded input and impairment arrays. A creator's generator
    // runs once per seed, never once per algorithm.
    let bytes = 0;
    function traces(count: number, first: number, holdout: boolean) {
        const tapes: Tape[] = [];
        for (let i = 0; i < count; i++) {
            const tape = makeTape(game, first + i, holdout);
            bytes += (tape.n + 1) * 10 + 512;
            if (bytes > 128 * 1024 * 1024)
                throw new Error(
                    "Reduce the training tape length or number of sessions"
                );
            tapes.push(tape);
        }
        return tapes;
    }
    const bank = regressionSet(game.name, hz, options.regressions);
    const training = traces(sessions, seed, false);
    const regressions = bank.seeds.map((s) => traces(1, s, true)[0]);
    training.push(...regressions);
    const baseline = { hz, heartbeat: 1, burst: hz / 5, tail: hz / 5 };
    const initial = [
        [1, 12, 12],
        [6, 1, 1],
        [3, 3, 2],
        [4, 6, 3],
        [5, 9, 1],
        [1, 4, 4],
        [3, 9, 6],
    ];
    if (fullWindow) initial[1] = [1, 12, 1];
    function rank(a: Candidate, b: Candidate) {
        const base = all[0].training;
        const penalty = (x: Candidate["training"]) =>
            noSlower(x, base) ? 0 : 1 + x.errors + x.late;
        return (
            penalty(a.training) - penalty(b.training) ||
            a.training.bytes - b.training.bytes ||
            a.training.packets - b.training.packets ||
            a.training.p99! - b.training.p99! ||
            id(a.schedule).localeCompare(id(b.schedule))
        );
    }
    for (let g = 0; g < generations; g++) {
        const ranked = all.slice().sort(rank);
        const candidates: {
            schedule: InputSchedule;
            parents: string[];
            m: Metrics;
        }[] = [];
        for (let attempt = 0; candidates.length < population; attempt++) {
            let schedule: InputSchedule,
                parents: string[] = [];
            if (!g) {
                const [heartbeat, burst, tail] = initial[candidates.length];
                schedule =
                    candidates.length === 0
                        ? { ...baseline, hz }
                        : {
                              hz,
                              heartbeat: heartbeat * scale,
                              burst: burst * scale,
                              tail: tail * scale,
                          };
            } else {
                const a = ranked[Math.floor(rng() * 3)].schedule;
                const b = ranked[Math.floor(rng() * 3)].schedule;
                parents = [id(a), id(b)];
                schedule = { ...a, tail: b.tail };
                const fields = ["heartbeat", "burst", "tail"] as const;
                const randomize = attempt >= 35;
                const field = fields[Math.floor(rng() * 3)];
                for (const key of fields)
                    if (randomize || key === field)
                        schedule[key] =
                            1 +
                            Math.floor(
                                rng() * (key === "heartbeat" ? hz / 10 : hz / 5)
                            );
                if (randomize) parents = [];
            }
            if (fullWindow && (g || candidates.length))
                schedule.fullWindow = true;
            if (seen.has(id(schedule))) continue;
            seen.add(id(schedule));
            candidates.push({ schedule, parents, m: metrics() });
        }
        // All generations face the same seeds. Held-out traces are never
        // available to parent selection, scoring or mutation.
        for (const tape of training) {
            for (const entry of candidates)
                score(tape, entry.schedule, entry.m);
        }
        for (const x of candidates)
            all.push({
                generation: g,
                parents: x.parents,
                schedule: x.schedule,
                training: summary(x.m),
            });
        winners.push(id(all.slice().sort(rank)[0].schedule));
    }
    const winner = all.slice().sort(rank)[0];
    const testSeed = seed + 0x40000000;
    const test = traces(holdout, testSeed, true);
    const control = evaluate(game, undefined, test);
    const finalist = evaluate(game, winner.schedule, test);
    const replay = regressions.length
        ? evaluate(game, winner.schedule, regressions)
        : undefined;
    const gates = {
        regressions: !replay || !replay.failures.length,
        training: noSlower(winner.training, all[0].training),
        ...deliveryChecks(control, finalist, sessions >= 16),
    };
    return {
        version: 1,
        game: game.name,
        hz,
        seed,
        testSeed,
        sessions,
        generations,
        fullWindow,
        simulatedTraces: training.length * all.length,
        distinctSeeds: training.length,
        fullMatches: holdout * 2 + regressions.length,
        regressions: replay ? { ...bank, replay } : undefined,
        winners,
        control,
        finalist,
        gates,
        recommendation: Object.values(gates).every(Boolean)
            ? winner.schedule
            : null,
        candidates: all,
    };
}

type Results = ReturnType<typeof evaluate>;
function deliveryChecks(
    control: Results,
    finalist: Results,
    enoughTraining: boolean
) {
    return {
        reference: !control.failed && !finalist.failed,
        timing: noSlower(finalist.timing, control.timing),
        repairs: finalist.repairs <= control.repairs,
        bytes:
            finalist.bytes < control.bytes &&
            finalist.packets <= control.packets,
        sample:
            finalist.matches >= 10 &&
            enoughTraining &&
            finalist.timing.changes > 0,
    };
}

/** Challenge a fixed schedule on a disjoint seed range. Never use these
 * outcomes for mutation, selection or automatic installation. */
export function verifySchedule<S>(
    game: Experiment<S>,
    report: ReturnType<typeof tune>,
    options: Pick<SearchOptions, "seed" | "holdout"> = {}
) {
    const seed = bounded(options.seed ?? 173, 1, 0x3fffffff);
    const holdout = bounded(options.holdout ?? 512, 10, 2000);
    const hz = game.rules.hz ?? 60;
    const required = [
        "training",
        "reference",
        "timing",
        "repairs",
        "bytes",
        "sample",
    ] as const;
    if (
        report?.version !== 1 ||
        report.game !== game.name ||
        report.hz !== hz ||
        !report.recommendation ||
        !required.every((key) => report.gates?.[key] === true) ||
        !Array.isArray(report.candidates) ||
        !report.candidates.some(
            (c) =>
                c?.schedule &&
                c.schedule.hz === hz &&
                id(c.schedule) === id(report.recommendation!)
        ) ||
        !Array.isArray(report.winners) ||
        report.winners.at(-1) !== id(report.recommendation) ||
        report.fullWindow !== !!report.recommendation.fullWindow
    )
        throw new Error(
            "Expected an accepted search report for this game and rate"
        );
    const sessions = bounded(report.sessions, 16, 100000);
    const { heartbeat, burst, tail, fullWindow } = report.recommendation;
    const selected: InputSchedule = {
        hz: report.recommendation.hz,
        heartbeat,
        burst,
        tail,
        fullWindow,
    };
    createInputSchedule(selected, hz);
    const testSeed = seed + 0x90000000;
    if (
        report.regressions &&
        (report.gates.regressions !== true ||
            !Array.isArray(report.regressions.excluded) ||
            !report.regressions.excluded.length ||
            report.regressions.excluded.some(
                ({ start, end }) =>
                    !Number.isSafeInteger(start) ||
                    !Number.isSafeInteger(end) ||
                    start >= end ||
                    (start < testSeed + holdout && end > testSeed)
            ))
    )
        throw new Error(
            "Use fresh verification seeds outside previous regression runs"
        );
    const test = Array.from({ length: holdout }, (_, i) =>
        makeTape(game, testSeed + i, true)
    );
    const control = evaluate(game, undefined, test);
    const finalist = evaluate(game, selected, test);
    const gates = deliveryChecks(control, finalist, sessions >= 16);
    return {
        version: 1,
        game: game.name,
        hz,
        seed,
        testSeed,
        simulatedTraces: 0,
        fullMatches: holdout * 2,
        selected,
        control,
        finalist,
        gates,
        recommendation: Object.values(gates).every(Boolean) ? selected : null,
    };
}
