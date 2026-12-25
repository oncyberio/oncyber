# Sports contact kernels

This is a standalone experiment. It does not change the game's contact
rules, rollback state or runtime dependencies. The game checks at most two
players against a ball per tick. Batches of 64 and 4096 represent independent
queries, such as many simultaneous simulations. A simulation cannot batch
future ticks that depend on the outcome of this one.

## Reproduce

Use Node 22.18+ or 24, Clang with a Wasm backend, `wasm-ld` on PATH, Rust
1.85+ with `wasm32-unknown-unknown`, and a host supporting Wasm SIMD.
No package install or network access is needed once those tools are present.
From the repository root run

```sh
cd games/runtime/bench/kernels
sh build.sh
node --experimental-strip-types contacts.test.ts
node --experimental-strip-types race.ts
```

The build uses `CXX` and `RUSTC` if set. It writes four freestanding modules
to the ignored `build/` directory. A missing module fails the comparison.
Use `race.ts --json` to keep every sample and quartiles. The two SIMD builds
enable LLVM auto-vectorization. To verify vector multiplication in both
batch loops with an optional disassembler, run

```sh
for f in build/*-simd.wasm; do
    wasm-objdump -d "$f" | grep -E 'func\[|i32x4.mul'
done
```

## What is tested

`near(x,z)` returns 1 when the horizontal ball-to-player offset lies strictly
inside the fixture's 700 mm radius. `swept(x,z,u,v)` tests whether the segment
from (x,z) to (x+u,z+v) ever enters that open disc. A stationary point on
the edge and a tangent both return 0. A path from (-250,699) to (250,699)
has two outside endpoints and returns 1. The test computes the closest point
on the segment using integer comparisons. It does not solve impact time,
collision response, height, possession or scoring.

Inputs are trusted, bounded integer millimetres. Each offset component has
magnitude at most 34,000. Travel is bounded by 500 per component, the sum of
24,000 mm/s ball and 6,000 mm/s player at 60 Hz. A start at least 1200 mm
away on either axis cannot enter. Each coordinate square fits a signed
32-bit integer. Their sum fits unsigned 32 bits. After the early rejection,
the squared cross product is below 1.44 trillion and fits both JS exact
integer arithmetic and Wasm i64. Revisit all bounds before changing units,
radius or speed. The harness validates the inputs before packing.

The independent BigInt oracle checks endpoints, the vertex and discriminant
of the squared-distance quadratic. Tests compare every flag on explicit
boundaries, 65,536 held-out pairs, unaligned batches and tails, and all timed
workloads. Fixture inputs use the first 512 non-scoring ticks from each
sport at each of 60 and 120 Hz. Each updated player is tested against the
incoming ball before contact response. The optional sweep holds that player
fixed and advances the ball at its incoming velocity. The dense workload
uses seed 713 and independent offsets within ±1200 mm.

## Timing

Each runner processes the same 4096 pairs per pass. One invocation takes a
group of N pairs and writes N byte flags. JS uses inlinable scalar tests on
interleaved rows or separate columns. The Wasm scalar variant crosses the
boundary once per pair. Copy batches transfer packed columns in and flags
out on each invocation. Resident batches read and write module memory
directly. The latter models a simulation already using those buffers.
Allocation, packing and compilation are outside the timer. Each invocation
consumes one flag. The harness doubles warm-up passes until a round takes
at least 3 ms, then rotates trial order for 15 timed rounds. Results are
elapsed nanoseconds per pair on warm, repeatedly reused data. They exclude
networking, physics response, rendering and device-specific costs.

## Example results

Keep the fixture's direct JS proximity check. At two pairs per call JS won
in all three runs. At 64 and 4096 pairs both SIMD proximity batches won
even with copies. For the fixture sweep, baseline C++ batches beat both
SIMD variants at those sizes. The crossover between two and 64 depends on
data layout, density, integration costs and host. No runtime auto-selection
or Wasm dependency follows from this experiment.

Linux x64, one logical core on an EPYC 7763 VM, Node 24.22.1, Clang 19.1.7,
Rust 1.85.1, LLVM 19.1.7. Both SIMD disassemblies had `i32x4.mul` in both
batch kernels. Each number is the median of three fresh processes' medians
in ns/pair. A suffix **v** indicates the SIMD build. C++ and Rust columns
show the best copied batch for each language. Resident shows the fastest
of all four preloaded builds. The per-pair Wasm call uses baseline builds.

| Data    | Test  | N    | JS rows | JS cols | C++ call | Rust call | C++    | Rust   | Resident |
| ------- | ----- | ---- | ------- | ------- | -------- | --------- | ------ | ------ | -------- |
| fixture | near  | 2    | 5.15    | 4.88    | 20.57    | 19.64     | 23.39  | 23.09v | 8.90     |
| fixture | near  | 64   | 2.34    | 2.52    | 15.57    | 16.06     | 1.54v  | 1.55v  | 0.76v    |
| fixture | near  | 4096 | 2.02    | 2.13    | 14.88    | 14.52     | 0.73v  | 0.73v  | 0.55v    |
| fixture | swept | 2    | 9.25    | 8.41    | 21.48    | 21.11     | 25.07  | 25.46  | 10.38    |
| fixture | swept | 64   | 8.59    | 3.98    | 17.98    | 17.26     | 2.70   | 2.99   | 2.04     |
| fixture | swept | 4096 | 7.79    | 3.79    | 18.07    | 17.25     | 2.16   | 2.47   | 1.81     |
| dense   | near  | 2    | 7.88    | 7.80    | 20.09    | 20.46     | 25.12v | 25.76v | 9.92v    |
| dense   | near  | 64   | 2.30    | 2.31    | 15.11    | 15.02     | 1.40v  | 1.44v  | 0.72v    |
| dense   | near  | 4096 | 1.97    | 2.04    | 14.50    | 14.48     | 0.72v  | 0.73v  | 0.54v    |
| dense   | swept | 2    | 16.04   | 16.10   | 24.49    | 25.14     | 30.84  | 33.57  | 13.99    |
| dense   | swept | 64   | 5.08    | 5.16    | 20.35    | 20.44     | 3.86   | 3.90v  | 3.15     |
| dense   | swept | 4096 | 4.88    | 5.14    | 20.31    | 21.02     | 3.37   | 3.24v  | 2.89     |

Process medians varied. For instance JS column sweeps on the fixture at
4096 pairs ranged from 3.73 to 8.38 ns/pair. Small differences between
compilers should be treated as ties. These warm timings are specific to
one server-side engine. Measure on target devices before moving buffers or
choosing a compiler.

## Offline Chromium cross-check

With the modules built, run from this folder using an existing Playwright
and esbuild installation. If those packages live outside the repository,
set `NODE_PATH` to their `node_modules` directory. Override `CHROMIUM` for
a different executable.

```sh
CHROMIUM=/usr/bin/chromium node --experimental-strip-types browser.ts > build/browser.json
```

The launcher bundles the same timing code in memory, opens a blank offline
page, blocks requests and injects the code and local Wasm bytes. The BigInt
oracle and all timed work run in the page. The JSON lists all trials in
order of median time for each workload, the individual samples and the
number of flags checked. No browser dependencies enter the runtime.

One headless Chromium 156.0.8078.79 process on the same VM, pinned to one
logical core, checked 1,993,344 flags across held-out pairs and tails and
589,824 flags across timed inputs. All agreed. Below are median ns/pair
over 15 rounds. JS shows the faster layout. Other columns follow the table
above. This run used esbuild 0.25.12 and Playwright 1.63.0.

| Data    | Test  | N    | JS    | C++ call | Rust call | C++   | Rust  | Resident |
| ------- | ----- | ---- | ----- | -------- | --------- | ----- | ----- | -------- |
| fixture | near  | 2    | 6.10  | 19.07    | 19.45     | 24.41 | 25.18 | 10.11    |
| fixture | near  | 64   | 2.43  | 16.02    | 16.02     | 1.41v | 1.34v | 0.74v    |
| fixture | near  | 4096 | 2.15  | 16.02    | 15.64     | 0.60v | 0.63v | 0.42v    |
| fixture | swept | 2    | 8.39  | 22.13    | 22.13     | 25.94 | 26.70 | 10.68    |
| fixture | swept | 64   | 4.67  | 19.07    | 19.45     | 2.96  | 3.15  | 2.10     |
| fixture | swept | 4096 | 4.01  | 17.93    | 17.93     | 2.24  | 2.38  | 1.81     |
| dense   | near  | 2    | 6.87  | 20.98    | 20.22     | 25.18 | 25.18 | 10.49v   |
| dense   | near  | 64   | 2.48  | 16.40    | 16.02     | 1.41v | 1.36v | 0.73v    |
| dense   | near  | 4096 | 2.24  | 16.40    | 15.26     | 0.62v | 0.62v | 0.43v    |
| dense   | swept | 2    | 11.06 | 25.18    | 27.47     | 32.04 | 36.62 | 15.64    |
| dense   | swept | 64   | 5.15  | 19.45    | 19.07     | 4.01  | 3.91v | 3.15v    |
| dense   | swept | 4096 | 5.15  | 20.60    | 19.84     | 3.62  | 3.53v | 2.96v    |

JS won both fixture tests at two pairs. For larger fixture batches, SIMD
won proximity and baseline C++ won sweeps. Relative rankings between
similarly fast candidates are uncertain. The browser timer stepped by
about 0.1 ms. After JIT optimization some two-pair rounds lasted only
0.3–0.4 ms, so those absolute numbers are especially coarse. This was
a CPU-only headless run without a render loop or event traffic.

### Using a different browser harness

Bundle `contacts.ts` and `cases.ts` with a TypeScript-aware bundler. Neither
imports a Node API. Pass compiled `WebAssembly.Module` objects keyed by
`cpp-base`, `rust-base`, `cpp-simd`, `rust-simd` to
`candidates(modules, samples(), 2, false)`. Each runner exposes `name`,
`run(group)` and reusable `flags`. Groups are zero-based and contiguous.
Set the last argument to `true` for the sweep. Read flags before the next
call because runners reuse storage. An empty module map runs just JS.
