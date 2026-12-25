// From multiplayer/, optionally passing an older matchWire.ts from a trusted
// checkout. Node runs the two modules side by side, then repeats in a separate
// process with GC tracing to keep instrumentation out of timings.
// node -r ts-node/register scripts/direct-codec-run.ts [path/to/matchWire.ts]
import { spawnSync } from "child_process";
import { resolve } from "path";
import * as current from "../../frontend/features/games/room/matchWire";
import { benchCodec, codecJobs, type Codec } from "./direct-codec";

const candidates: Record<string, Codec> = {};
const older = process.argv[2];
if (older) candidates.baseline = require(resolve(older));
candidates.current = current;
const count = 30000;

// Sum V8's bytes allocated between collections, including collected objects.
// The two forced collections delimit the sample. This excludes external
// backing stores such as the exact-size ArrayBuffer returned on each encode.
function sampleHeap() {
    for (const { fixture, op, jobs } of codecJobs(candidates)) {
        for (const { name, run } of jobs) {
            let sum = 0;
            for (let i = 0; i < 10000; i++) sum += run(i & 31);
            global.gc!();
            console.log("BEGIN", name, fixture, op);
            for (let i = 0; i < count; i++) sum += run(i & 31);
            global.gc!();
            console.log("END", sum);
        }
    }
}

function measure() {
    const timings = benchCodec(candidates);
    const child = spawnSync(process.execPath, ["--expose-gc", "--trace-gc-nvp", "-r", "ts-node/register/transpile-only", __filename, older || "", "--sample-heap"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    if (child.error) throw child.error;
    if (child.status !== 0) throw Error(child.stderr || "GC trace failed");
    const heap = new Map<string, number>();
    let key = "",
        total = 0;
    for (const line of child.stdout.split("\n")) {
        if (line.startsWith("BEGIN ")) {
            key = line.slice(6);
            total = 0;
        } else if (key && line.startsWith("END ")) {
            if (!total) throw Error("Missing V8 allocation counters");
            heap.set(key, Math.round(total / count));
            key = "";
        } else if (key) {
            const bytes = / allocated=(\d+) /.exec(line);
            if (bytes) total += Number(bytes[1]);
        }
    }
    console.log("Node", process.version, "V8", process.versions.v8);
    console.table(
        timings.map((result) => {
            const heapB = heap.get([result.name, result.fixture, result.op].join(" "));
            if (heapB === undefined) throw Error("Incomplete V8 trace");
            return { ...result, heapB };
        })
    );
}
if (process.argv[3] === "--sample-heap") sampleHeap();
else measure();
