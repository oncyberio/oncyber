// Side-by-side replay against a local checkout of games/runtime. No network.
import { strict as assert } from "node:assert";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createRollback } from "../src/rollback.ts";
import { fixture } from "./fixtures.ts";

if (!process.argv[2])
    throw new Error("Pass a reference games/runtime directory");
const old = await import(
    pathToFileURL(resolve(process.argv[2], "src/rollback.ts"))
);
const runs = [];
for (const hz of [60, 120])
    for (const count of [2, 8]) {
        const players = Array.from({ length: count }, (_, i) => "p" + i);
        const rules = fixture("football", hz);
        // The extra seats contribute to the second player's buttons.
        const step = (state, input, t) =>
            rules.step(
                state,
                [input[0], input.slice(1).reduce((n, x) => n ^ x, 0)],
                t
            );
        let rng = 42;
        const random = (limit) =>
            (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) % limit;
        const startTick = 64997;
        const tape = [];
        let time = startTick;
        for (let t = 0; t < 1600; t++) {
            const incoming = [];
            for (let i = 1; i < count; i++) {
                if (random(5) === 0) continue;
                const at = time + random(hz / 2 + 4) - hz / 4 - 1;
                const values = Array.from({ length: 1 + random(hz / 5) }, () =>
                    random(32)
                );
                incoming.push({
                    from: players[i],
                    kind: "state",
                    seq: t + 1,
                    data: ["rb1", "test", at, values],
                });
            }
            const span = random(9) === 0 ? hz / 10 : hz / 60;
            tape.push({ span, incoming });
            time += span;
        }
        const run = (create, trace) => {
            const add = (...args) => trace?.push(args);
            const game = create({
                ...rules,
                step,
                players,
                startTick,
                self: players[0],
                round: "test",
                authority: () => players[0],
                channel: { state: add, event: add },
            });
            const begin = performance.now();
            for (const { incoming, span } of tape) {
                for (const packet of incoming) {
                    const accepted = game.receive(packet);
                    if (trace) trace.push(accepted);
                }
                game.update(span / hz, (t) => t & 31);
                if (trace)
                    trace.push([
                        game.state,
                        game.checkpoint,
                        { ...game.stats },
                    ]);
            }
            return ((performance.now() - begin) * 1000) / tape.length;
        };
        const versions = [old.createRollback, createRollback];
        const traces = [[], []];
        versions.forEach((fn, i) => run(fn, traces[i]));
        assert.equal(traces[0].length, traces[1].length);
        traces[0].forEach((value, i) => assert.deepEqual(traces[1][i], value));
        const costs = [[], []];
        for (let n = 0; n < 12; n++)
            for (const index of [n % 2, 1 - (n % 2)]) {
                const us = run(versions[index]);
                if (n > 2) costs[index].push(us);
            }
        const [beforeUs, afterUs] = costs.map(
            (arr) => arr.slice().sort((a, b) => a - b)[4]
        );
        runs.push({
            hz,
            count,
            checks: traces[0].length,
            beforeUs,
            afterUs,
            costs,
        });
    }
console.log(JSON.stringify(runs));
