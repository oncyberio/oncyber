// Reproduce the complete two-generation study with no site or browser.
// Node 24. Each run gets its own output directory. No automatic rollout.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sportsExperiment, tune, verifySchedule } from "../../games/runtime/bench/tune.ts";

const [dir, sport] = process.argv.slice(2);
if (!dir || !["football", "basketball"].includes(sport)) throw new Error("Pass a fresh output directory and football or basketball");
mkdirSync(dir);
let trials = 0,
    matches = 0;
function save(name, report) {
    writeFileSync(join(dir, name + ".json"), JSON.stringify(report) + "\n", { flag: "wx" });
    trials += report.simulatedTraces;
    matches += report.fullMatches;
    console.log(name, report.recommendation ?? Object.keys(report.gates).filter((k) => !report.gates[k]));
    return report;
}
const game = sportsExperiment(sport);
const options = { sessions: 4096, generations: 4, holdout: 512, fullWindow: true };
const original = save("initial", tune(game, { ...options, seed: 42424242 }));
if (!original.recommendation) throw new Error("Initial search rejected all candidates");
const verify = (name, report, seed) => save(name, verifySchedule(game, report, { seed, holdout: 2000 }));
const first = verify("first", original, 99999989);
const previous = [77000011, 88888889].map((seed) => verify("challenge-" + seed, original, seed));
const failures = previous.some((r) => r.control.failures.length || r.finalist.failures.length);
const challenger = failures && save("next", tune(game, { ...options, seed: 61000013, regressions: previous }));
// Decide before inspecting the final cohort. Never try a second choice
// on that cohort following a rejection.
const retained = challenger?.recommendation ? challenger : first.recommendation && previous.every((r) => r.recommendation) ? original : null;
const last = retained && verify("locked", retained, 190000113);
const high = sportsExperiment(sport, 120);
const highSearch = save("high", tune(high, { ...options, seed: 51000031, sessions: 1024, holdout: 128 }));
if (highSearch.recommendation) save("high-locked", verifySchedule(high, highSearch, { seed: 99999989, holdout: 1024 }));
console.log({ sport, trials, matches, retained: last?.recommendation ?? null });
if (!last?.recommendation) process.exitCode = 1;
