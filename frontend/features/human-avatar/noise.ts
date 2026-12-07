/**
 * Noise worked out on the processor, for baking pictures: the same kinds
 * the shaders use (smooth noise, layered noise, cells), though not the
 * same numbers.
 */
function hash(x: number, y: number, z: number): number {
    let h =
        Math.imul(x, 374761393) ^
        Math.imul(y, 668265263) ^
        Math.imul(z, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** Smooth noise, -1 to 1. */
export function noise3(x: number, y: number, z: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const fx = x - xi;
    const fy = y - yi;
    const fz = z - zi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const w = fz * fz * (3 - 2 * fz);
    let sum = 0;
    for (let k = 0; k < 2; k++)
        for (let j = 0; j < 2; j++)
            for (let i = 0; i < 2; i++)
                sum +=
                    hash(xi + i, yi + j, zi + k) *
                    (i ? u : 1 - u) *
                    (j ? v : 1 - v) *
                    (k ? w : 1 - w);
    return sum * 2 - 1;
}

/** Layers of smooth noise, each twice as fine and half as strong. */
export function layered(
    x: number,
    y: number,
    z: number,
    layers: number
): number {
    let sum = 0;
    let size = 1;
    let strength = 1;
    for (let l = 0; l < layers; l++) {
        sum += noise3(x * size, y * size, z * size) * strength;
        size *= 2;
        strength *= 0.5;
    }
    return sum;
}

/** Distance to the nearest of a scatter of points, one a unit cell. */
export function cells(x: number, y: number, z: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    let best = 9;
    for (let k = -1; k <= 1; k++)
        for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
                const cx = xi + i;
                const cy = yi + j;
                const cz = zi + k;
                const dx = cx + hash(cx, cy, cz) - x;
                const dy = cy + hash(cy, cz, cx + 17) - y;
                const dz = cz + hash(cz, cx, cy + 41) - z;
                const d = dx * dx + dy * dy + dz * dz;
                if (d < best) best = d;
            }
    return Math.sqrt(best);
}

export const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
