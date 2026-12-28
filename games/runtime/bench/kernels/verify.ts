import { candidates, type Pair, type Modules } from "./contacts.ts";
import { oracle, randomPairs, samples } from "./cases.ts";

export function check(modules: Modules, pairs: Pair[], n: number) {
    let flags = 0;
    for (const continuous of [false, true]) {
        const expected = Uint8Array.from(pairs, (p) => oracle(p, continuous));
        for (const runner of candidates(modules, pairs, n, continuous)) {
            for (let group = 0; group < pairs.length / n; group++) {
                runner.flags.fill(255);
                runner.run(group);
                for (let i = 0; i < n; i++) {
                    if (runner.flags[i] !== expected[group * n + i]) {
                        throw new Error(
                            runner.name +
                                " group " +
                                group +
                                " n=" +
                                n +
                                " sweep=" +
                                continuous +
                                " index=" +
                                i
                        );
                    }
                    flags++;
                }
            }
        }
    }
    return flags;
}

export function heldOut(modules: Modules) {
    let flags = 0;
    for (let seed = 1; seed <= 16; seed++) {
        const pairs = randomPairs(0xace23 + seed, 4096);
        flags += check(modules, pairs, 4096);
        for (const n of [1, 3, 7, 15, 17, 65, 257])
            flags += check(modules, pairs.slice(0, n * 3), n);
    }
    return flags;
}

export function timed(modules: Modules) {
    let flags = 0;
    for (const pairs of [samples(), randomPairs(713, 4096, true)])
        for (const n of [2, 64, 4096]) flags += check(modules, pairs, n);
    return flags;
}

export function verify(modules: Modules) {
    return { heldOutFlags: heldOut(modules), timedFlags: timed(modules) };
}
