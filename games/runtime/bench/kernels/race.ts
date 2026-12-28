import { load } from "./modules.ts";
import { benchmark } from "./timing.ts";

const { rounds, sink, rows } = benchmark(load());
if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ node: process.version, rounds, sink, rows }));
} else {
    console.log(process.version, "median ns/pair", rounds, "rounds", sink);
    const names = rows[0].trials.map((t) => t.name).sort();
    console.table(
        rows.map(({ workload, test, n, trials }) => ({
            workload,
            test,
            n,
            ...Object.fromEntries(
                names.map((name) => [
                    name,
                    trials.find((t) => t.name === name)!.median.toFixed(2),
                ])
            ),
        }))
    );
}
