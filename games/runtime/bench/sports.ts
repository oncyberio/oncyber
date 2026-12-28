import { strict as assert } from "assert";
import { createMatchChannel } from "../src/match.ts";
import { createRollback } from "../src/rollback.ts";
import { fixture, tape, type Rate, type Sport } from "./fixtures.ts";

const seconds = 60;
const fps = 60;
const players = ["host", "guest"];
type Link = "local" | "loss" | "burst";

function p95(values: number[]) {
    return values.sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1];
}

function run(sport: Sport, hz: Rate, link: Link) {
    const rules = fixture(sport, hz);
    const { inputs, reference } = tape(rules, seconds);
    let seed = 713;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let frame = 0;
    let lost = 0;
    let confirmations = 0;
    const peers = players.map((self, i) => {
        const inbox = new Map<number, string[]>();
        const channel = createMatchChannel({
            now: () => (frame * 1000) / fps,
            post(packet) {
                const state = Array.isArray(packet) && packet[1] === 0;
                const delay =
                    link === "local"
                        ? 1
                        : state
                        ? 1 + Math.floor(random() * 5)
                        : 3;
                const drop = state && link !== "local" && random() < 0.05;
                const outage =
                    link === "burst" &&
                    i === 0 &&
                    frame < seconds * fps &&
                    frame % 600 < 24;
                if (drop || (state && outage)) {
                    lost++;
                    return;
                }
                if (!state && Array.isArray(packet) && frame < seconds * fps) {
                    const [, , tick, text] = packet[2];
                    assert.equal(text, JSON.stringify(reference[tick]));
                    confirmations++;
                }
                const other = peers[1 - i].inbox;
                const due = frame + delay;
                const queue = other.get(due) ?? [];
                queue.push(JSON.stringify(packet));
                other.set(due, queue);
            },
        });
        const game = createRollback({
            ...rules,
            players,
            self,
            round: sport,
            authority: () => players[0],
            channel,
        });
        function step() {
            for (const data of inbox.get(frame) ?? []) {
                const packet = channel.receive(
                    players[1 - i],
                    JSON.parse(data)
                );
                if (packet) game.receive(packet);
            }
            inbox.delete(frame);
            game.update(1 / fps, (t) => inputs[t]?.[i] ?? 0);
            channel.pump();
        }
        return { step, game, channel, inbox };
    });
    const costs: number[] = [];
    const errors: number[] = [];
    let mismatches = 0;
    const [a, b] = peers.map((p) => p.game);
    const cpu = process.cpuUsage();
    for (; frame < seconds * fps; frame++) {
        for (const peer of peers) {
            const start = performance.now();
            peer.step();
            costs.push(1000 * (performance.now() - start));
        }
        const x = a.state,
            y = b.state;
        if (JSON.stringify(x) !== JSON.stringify(y)) mismatches++;
        errors.push(Math.hypot(x.x - y.x, x.y - y.y, x.z - y.z));
    }
    const usage = process.cpuUsage(cpu);
    const drops = lost;
    const replayed = a.stats.replayed + b.stats.replayed;
    const repairs = b.stats.corrections;
    assert.equal(confirmations, 2 * seconds - 1);
    // Continue with both controls released to retire the last predictions.
    let expected = reference.at(-1)!;
    for (; frame < (seconds + 1) * fps; frame++) {
        for (const peer of peers) peer.step();
        for (let i = 0; i < hz / fps; i++)
            expected = rules.step(expected, [0, 0], (frame * hz) / fps + i + 1);
    }
    for (const { game, channel } of peers) {
        assert.equal(game.tick, (seconds + 1) * hz);
        assert.equal(channel.stats.dropped, 0);
        assert.deepEqual(game.state, expected);
        assert.ok(game.stats.rollbacks > 0);
    }
    assert.deepEqual(a.checkpoint, b.checkpoint);
    assert.ok(expected.shots > 0 && expected.score.every((n) => n > 0));
    assert.ok(b.stats.verified > 0);
    assert.equal(b.stats.corrections > 0, link === "burst");
    return {
        sport,
        hz,
        link,
        drops,
        cpuUs: +((usage.user + usage.system) / costs.length).toFixed(2),
        p95Us: +p95(costs).toFixed(2),
        unequalPct: +((100 * mismatches) / errors.length).toFixed(1),
        p95BallMm: Math.round(p95(errors)),
        replayed,
        repairs,
        score: expected.score.join("-"),
    };
}

// Warm up the same code paths before collecting timings.
run("football", 60, "burst");
run("basketball", 120, "loss");
const rows = [];
for (const sport of ["basketball", "football"] as const)
    for (const hz of [60, 120] as const)
        for (const link of ["local", "loss", "burst"] as const)
            rows.push(run(sport, hz, link));
console.table(rows);
