/**
 * An eyeball's place and size, read off its vertices, and the looks an
 * iris can have. Shared by the shader and the baker.
 */
export interface EyeBall {
    centre: [number, number, number];
    /** From the centre out through the cornea's top. */
    axis: [number, number, number];
    /** The eyeball's radius away from the cornea. */
    radius: number;
    /** How far along the axis the cornea's top is from the centre. */
    apex: number;
}

export function eyeBall(p: Float32Array, from: number, to: number): EyeBall {
    // The ball that fits the vertices best (least squares).
    const ata = new Float64Array(16);
    const atb = new Float64Array(4);
    for (let i = from; i < to; i++) {
        const row = [2 * p[i * 3], 2 * p[i * 3 + 1], 2 * p[i * 3 + 2], 1];
        const b = p[i * 3] ** 2 + p[i * 3 + 1] ** 2 + p[i * 3 + 2] ** 2;
        for (let r = 0; r < 4; r++) {
            atb[r] += row[r] * b;
            for (let c = 0; c < 4; c++) ata[r * 4 + c] += row[r] * row[c];
        }
    }
    const a = Array.from({ length: 4 }, (_, r) => [
        ...ata.slice(r * 4, r * 4 + 4),
        atb[r],
    ]);
    for (let c = 0; c < 4; c++) {
        let best = c;
        for (let r = c + 1; r < 4; r++)
            if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
        [a[c], a[best]] = [a[best], a[c]];
        for (let r = 0; r < 4; r++) {
            if (r === c) continue;
            const f = a[r][c] / a[c][c];
            for (let k = c; k < 5; k++) a[r][k] -= f * a[c][k];
        }
    }
    const s = a.map((row, i) => row[4] / row[i]);
    let far = 0;
    let axis: [number, number, number] = [0, 0, 1];
    const dists: number[] = [];
    for (let i = from; i < to; i++) {
        const v: [number, number, number] = [
            p[i * 3] - s[0],
            p[i * 3 + 1] - s[1],
            p[i * 3 + 2] - s[2],
        ];
        const d = Math.hypot(v[0], v[1], v[2]);
        dists.push(d);
        if (d > far) {
            far = d;
            axis = [v[0] / d, v[1] / d, v[2] / d];
        }
    }
    dists.sort((x, y) => x - y);
    return {
        centre: [s[0], s[1], s[2]],
        axis,
        radius: dists[dists.length >> 1],
        apex: far,
    };
}

export interface EyeLook {
    /** The iris's colour, linear. */
    iris: [number, number, number];
    /** The colour nearer the pupil. */
    inner: [number, number, number];
    /** The pupil's radius as a part of the iris's. */
    pupil: number;
}

export const EYE_BROWN: EyeLook = {
    iris: [0.115, 0.05, 0.018],
    inner: [0.22, 0.105, 0.035],
    pupil: 0.3,
};
export const EYE_BLUE: EyeLook = {
    iris: [0.12, 0.22, 0.34],
    inner: [0.42, 0.36, 0.22],
    pupil: 0.3,
};
export const EYE_GREEN: EyeLook = {
    iris: [0.16, 0.24, 0.12],
    inner: [0.42, 0.3, 0.1],
    pupil: 0.3,
};
