import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { sdk, PACKED } from "./paths.mjs";
import { UsageError } from "./args.mjs";

// Only a developer's explicit local command can execute an experiment.
// Never import a game's code as part of check, upload or server-side builds.
export async function netbench(name, flags, cwd) {
    if (PACKED) await import("./register.mjs");
    const { tune, verifySchedule, sportsExperiment } = await import(
        pathToFileURL(sdk("games/runtime/bench/tune.ts")).href
    );
    const opts = { fullWindow: flags["full-window"] === true };
    for (const [field, max] of Object.entries({
        sessions: 100000,
        generations: 8,
        holdout: 2000,
        seed: 0x3fffffff,
    })) {
        if (flags[field] === undefined) continue;
        const value = Number(flags[field]);
        if (!Number.isSafeInteger(value) || value < 1 || value > max)
            throw new UsageError(
                `--${field} must be an integer between 1 and ${max}`,
                "netbench"
            );
        opts[field] = value;
    }
    const hz = Number(flags.hz ?? 60);
    if (![60, 120].includes(hz))
        throw new UsageError("Choose 60 or 120 Hz", "netbench");
    let reportInput;
    if (flags.verify !== undefined) {
        if (
            flags.regressions !== undefined ||
            flags.sessions !== undefined ||
            flags.generations !== undefined ||
            flags["full-window"] ||
            (opts.holdout !== undefined && opts.holdout < 10)
        )
            throw new UsageError(
                "Verification takes the schedule from a search report and needs at least 10 holdouts",
                "netbench"
            );
        reportInput = JSON.parse(
            await readFile(resolve(cwd, flags.verify), "utf8")
        );
    }
    if (flags.regressions !== undefined) {
        const prior = JSON.parse(
            await readFile(resolve(cwd, flags.regressions), "utf8")
        );
        opts.regressions = Array.isArray(prior) ? prior : [prior];
    }
    let experiment;
    if (["football", "basketball"].includes(name)) {
        experiment = sportsExperiment(name, hz);
    } else {
        if (!name.endsWith(".mjs") || flags.hz !== undefined)
            throw new UsageError(
                "Supply a local .mjs file with its own simulation rate",
                "netbench"
            );
        experiment = (await import(pathToFileURL(resolve(cwd, name)).href))
            .default;
        if (
            !experiment?.rules ||
            typeof experiment.inputs !== "function" ||
            typeof experiment.name !== "string"
        )
            throw new Error(
                "Expected a default export with name, rules and inputs"
            );
    }
    const report =
        flags.verify !== undefined
            ? verifySchedule(experiment, reportInput, opts)
            : tune(experiment, opts);
    if (flags.json) console.log(JSON.stringify(report));
    else {
        console.log(
            `${report.game}, ${report.hz} Hz, ${report.simulatedTraces} transport trials, ${report.fullMatches} SDK matches`
        );
        for (const [label, row] of [
            ["Default", report.control],
            ["Finalist", report.finalist],
        ]) {
            console.log(
                `${label}   ${row.bytes} input bytes, ${row.packets} packets, ${row.timing.p95} ticks p95, ${row.failed} failed matches`
            );
        }
        if (report.recommendation)
            console.log(
                "Suggested schedule",
                JSON.stringify(report.recommendation)
            );
        else
            console.log(
                "Keep the existing schedule. Failed checks",
                Object.keys(report.gates)
                    .filter((key) => !report.gates[key])
                    .join(", ")
            );
    }
    // A safe rejection is a successful search. Broken offline parity is an error.
    if (flags.verify !== undefined) return report.recommendation ? 0 : 1;
    return report.gates.reference ? 0 : 1;
}
