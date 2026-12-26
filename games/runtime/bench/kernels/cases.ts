import { fixture, tape } from "../fixtures.ts";
import type { Pair } from "./contacts.ts";

// For each sports fixture, sample the updated player relative to the
// incoming ball. Ignore resets. Sweep the ball at incoming velocity with
// the player stationary. This is a candidate test before contact response.
export function samples(): Pair[] {
    const pairs: Pair[] = [];
    for (const sport of ["basketball", "football"] as const) {
        for (const hz of [60, 120] as const) {
            const { reference } = tape(fixture(sport, hz), 12);
            let ticks = 0;
            for (let i = 1; i < reference.length && ticks < 512; i++) {
                const ball = reference[i - 1];
                const next = reference[i];
                if (next.score !== ball.score) continue;
                for (const [x, z] of next.players)
                    pairs.push([
                        x - ball.x,
                        z - ball.z,
                        -Math.round(ball.vx / hz),
                        -Math.round(ball.vz / hz),
                    ]);
                ticks++;
            }
        }
    }
    if (pairs.length !== 4096) throw new Error("Fixture ended early");
    return pairs;
}

export function randomPairs(seed: number, n: number, dense = false): Pair[] {
    function integer(max: number) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor((seed / 2 ** 32) * (2 * max + 1)) - max;
    }
    return Array.from({ length: n }, (_, i) => {
        const bound = dense || i % 2 ? 1200 : 34000;
        return [integer(bound), integer(bound), integer(500), integer(500)];
    });
}

// Independent exact integer oracle. Both endpoints are checked first.
// With both endpoints outside, an open interval of penetration exists iff
// the quadratic has two real roots and its vertex lies inside the segment.
export function oracle([x, z, u, v]: Pair, continuous: boolean) {
    const X = BigInt(x),
        Z = BigInt(z),
        U = BigInt(u),
        V = BigInt(v);
    const c = X * X + Z * Z - 490000n;
    if (!continuous || c < 0n) return +(c < 0n);
    const a = U * U + V * V;
    const b = 2n * (X * U + Z * V);
    if (a + b + c < 0n) return 1;
    return +(b < 0n && -b < 2n * a && b * b > 4n * a * c);
}
