import { candidates, type Runner, type Modules } from "./contacts.ts";
import { randomPairs, samples } from "./cases.ts";
export { verify } from "./verify.ts";

const rounds = 15;
let sink = 0;

function measure(runner: Runner, groups: number, calls: number) {
    const { run, flags } = runner;
    const mask = flags.length - 1;
    let total = 0;
    const start = performance.now();
    for (let i = 0; i < calls; i++) {
        run(i & (groups - 1));
        total += flags[i & mask];
    }
    const ms = performance.now() - start;
    sink = (sink + total) | 0;
    return ms;
}

function race(runners: Runner[], n: number) {
    const groups = 4096 / n;
    const trials = runners.map((runner) => {
        let calls = groups;
        while (measure(runner, groups, calls) < 3) calls *= 2;
        return { runner, calls, times: [] as number[] };
    });
    for (let round = 0; round < rounds; round++) {
        for (let j = 0; j < trials.length; j++) {
            const trial = trials[(j + round * 5) % trials.length];
            const ms = measure(trial.runner, groups, trial.calls);
            trial.times.push((ms * 1e6) / (n * trial.calls));
        }
    }
    return trials
        .map(({ runner, calls, times }) => {
            times.sort((a, b) => a - b);
            return {
                name: runner.name,
                calls,
                median: times[7],
                p25: times[3],
                p75: times[11],
                times,
            };
        })
        .sort((a, b) => a.median - b.median);
}

export function benchmark(modules: Modules) {
    sink = 0;
    const rows = [];
    for (const [workload, pairs] of [
        ["fixture", samples()],
        ["dense", randomPairs(713, 4096, true)],
    ] as const) {
        for (const continuous of [false, true]) {
            const test = continuous ? "swept" : "near";
            for (const n of [2, 64, 4096]) {
                const trials = race(
                    candidates(modules, pairs, n, continuous),
                    n
                );
                rows.push({ workload, test, n, trials });
            }
        }
    }
    return { rounds, sink, rows };
}
