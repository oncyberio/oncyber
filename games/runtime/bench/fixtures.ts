// Synthetic two-seat collision fixtures. Distances in mm, velocities in mm/s.
import type { RollbackRules } from "../src/rollback.ts";

export type Sport = "basketball" | "football";
export type Rate = 60 | 120;
const { abs, round, sign } = Math;
const clamp = (n: number, limit: number) =>
    Math.max(-limit, Math.min(n, limit));
const initial = {
    players: [
        [-5000, 0],
        [5000, 0],
    ],
    x: -3000,
    y: 0,
    z: 600,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: -1,
    shots: 0,
    score: [0, 0],
};
type Position = typeof initial;
const inside = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
function pair(p: unknown, low: number, high: number) {
    return (
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((n) => inside(n, low, high))
    );
}

export function fixture(sport: Sport, hz: Rate): RollbackRules<Position> {
    const hoops = sport === "basketball";
    return {
        initial,
        hz,
        maxInput: 31,
        isState(value) {
            const s = value as Position;
            return (
                !!s &&
                Array.isArray(s.players) &&
                s.players.length === 2 &&
                s.players.every((p) => pair(p, -10000, 10000)) &&
                pair(s.score, 0, 10000) &&
                inside(s.owner, -1, 1) &&
                inside(s.shots, 0, 10000) &&
                inside(s.y, 0, 10000) &&
                [s.x, s.z, s.vx, s.vy, s.vz].every((n) =>
                    inside(n, -24000, 24000)
                )
            );
        },
        step(state, inputs) {
            const players = state.players.map(([x, z], i) => {
                const n = inputs[i];
                const dx = (n & 1) - ((n >> 1) & 1);
                const dz = ((n >> 2) & 1) - ((n >> 3) & 1);
                const stride = round((dx && dz ? 4200 : 6000) / hz);
                return [
                    clamp(x + stride * dx, 9800),
                    clamp(z + stride * dz, 4800),
                ];
            });
            const s = { ...state, players };
            for (const [i, [x, z]] of players.entries()) {
                const side = i ? -1 : 1;
                const near = (x - s.x) ** 2 + (z - s.z) ** 2 < 700 ** 2;
                if (hoops && s.owner < 0 && near && s.y < 1600 && s.vy <= 0)
                    s.owner = i;
                if (hoops ? s.owner !== i : !near || s.y > 650) continue;
                if (hoops) {
                    s.x = x;
                    s.y = 1900;
                    s.z = z;
                    s.vx = s.vy = s.vz = 0;
                    if (!(inputs[i] & 16)) return s;
                } else if (!(inputs[i] & 16)) {
                    // A defender can deflect a low shot.
                    if ((s.x - x) * s.vx < 0) s.vx = round(-s.vx * 0.65);
                    continue;
                }
                // Aim across the court with occasional misses.
                const miss = ++s.shots % 3 === 0;
                s.owner = -1;
                s.vx = hoops ? side * 9000 - s.x : side * 15500;
                s.vy = hoops ? 6100 : 2500;
                s.vz = (miss ? (hoops ? 600 : 4200) : 0) - s.z;
                break;
            }
            s.vy -= round(9800 / hz);
            s.x += round(s.vx / hz);
            s.y += round(s.vy / hz);
            s.z += round(s.vz / hz);
            const scored = hoops
                ? state.y > 3050 &&
                  s.y <= 3050 &&
                  (abs(s.x) - 9000) ** 2 + s.z ** 2 <= 225 ** 2
                : abs(s.x) >= 10000 && abs(s.z) < 1800 && s.y < 2000;
            if (scored) {
                const score = [...s.score];
                score[s.x > 0 ? 0 : 1] += hoops ? 2 : 1;
                return {
                    ...initial,
                    shots: s.shots,
                    score,
                    x: sign(s.x) * 3000,
                };
            }
            if (s.y <= 0) {
                s.y = 0;
                s.vy = abs(s.vy) < 300 ? 0 : round(-s.vy * 0.7);
                const drag = 1 - 2 / hz;
                s.vx = round(s.vx * drag);
                s.vz = round(s.vz * drag);
            }
            if (abs(s.x) >= 10000) {
                s.x = clamp(s.x, 9999);
                s.vx = round(-s.vx * 0.8);
            }
            if (abs(s.z) >= 5000) {
                s.z = clamp(s.z, 4999);
                s.vz = round(-s.vz * 0.8);
            }
            return s;
        },
    };
}

// Generate once against a synchronous reference. A replay must use the
// original controls even if one peer predicted a different ball position.
export function tape(rules: RollbackRules<Position>, seconds: number) {
    const hz = rules.hz!;
    let state = rules.initial;
    const inputs = [[0, 0]];
    const reference = [state];
    for (let tick = 1; tick <= seconds * hz; tick++) {
        const buttons = state.players.map(([x, z], i) => {
            const carrying = state.owner === i;
            const dx = (carrying ? (i ? -9000 : 9000) : state.x) - x;
            const dz = (carrying ? 0 : state.z) - z;
            const fire = carrying
                ? abs(dx) < 7200
                : tick % (hz / 4 + i + 1) === 0;
            return (
                (dx > 80 ? 1 : dx < -80 ? 2 : 0) |
                (dz > 80 ? 4 : dz < -80 ? 8 : 0) |
                (fire ? 16 : 0)
            );
        });
        inputs.push(buttons);
        state = rules.step(state, buttons, tick);
        reference.push(state);
    }
    return { inputs, reference };
}
