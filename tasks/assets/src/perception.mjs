// From a picture's depth and normal maps to a depth you can build on.
//
// Frames: the camera frame here is x right, y down, z forward (the image's
// own axes). A pixel (u, v), counted from the top-left corner with its
// centre at +0.5, looks along r = ((u - cx) / f, (v - cy) / f, 1), and a
// point at depth d (distance along z, not along the ray) is d * r.
//
// The steps, each its own function so a test can hold it:
//   decodeNormals    the normal map's colours to unit vectors
//   orientNormals    which way its axes point, found by agreeing with depth
//   calibrate        the field of view and the depth offset a single picture
//                    leaves unknown, found the same way
//   refine           depth that follows the normals' fine shape, keeps the
//                    depth map's overall distances, and never smooths
//                    across a real step (a screened Poisson solve)
import { decodeDepthImage } from "./hilbert.mjs";

/** Focal length in pixels for a horizontal field of view in degrees. */
export function focalFor(width, fovDeg) {
    return width / 2 / Math.tan(((fovDeg / 2) * Math.PI) / 180);
}

/** Normal map colours to unit vectors, as the map stores them (unoriented). */
export function decodeNormals({ data, width, height, channels }) {
    const n = width * height;
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        const o = i * channels;
        let x = (data[o] / 255) * 2 - 1;
        let y = (data[o + 1] / 255) * 2 - 1;
        let z = (data[o + 2] / 255) * 2 - 1;
        const l = Math.hypot(x, y, z) || 1;
        out[i * 3] = x / l;
        out[i * 3 + 1] = y / l;
        out[i * 3 + 2] = z / l;
    }
    return out;
}

/** Applies sign flips to a normal field, giving the camera frame above. */
export function flipNormals(normals, signs) {
    const out = new Float32Array(normals.length);
    for (let i = 0; i < normals.length; i += 3) {
        out[i] = normals[i] * signs[0];
        out[i + 1] = normals[i + 1] * signs[1];
        out[i + 2] = normals[i + 2] * signs[2];
    }
    return out;
}

/**
 * Normals of the surface the depth map draws, in the camera frame, facing
 * the camera. NaN where a neighbour is missing.
 */
export function depthNormals(depth, width, height, f) {
    const cx = width / 2;
    const cy = height / 2;
    const out = new Float32Array(width * height * 3).fill(NaN);
    const P = (x, y) => {
        const d = depth[y * width + x];
        return [((x + 0.5 - cx) / f) * d, ((y + 0.5 - cy) / f) * d, d];
    };
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const i = y * width + x;
            if (!Number.isFinite(depth[i])) continue;
            const a = P(x - 1, y);
            const b = P(x + 1, y);
            const c = P(x, y - 1);
            const e = P(x, y + 1);
            const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            const dv = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
            let nx = du[1] * dv[2] - du[2] * dv[1];
            let ny = du[2] * dv[0] - du[0] * dv[2];
            let nz = du[0] * dv[1] - du[1] * dv[0];
            const l = Math.hypot(nx, ny, nz);
            if (!(l > 0)) continue;
            const p = P(x, y);
            const s = nx * p[0] + ny * p[1] + nz * p[2] > 0 ? -1 : 1;
            out[i * 3] = (s * nx) / l;
            out[i * 3 + 1] = (s * ny) / l;
            out[i * 3 + 2] = (s * nz) / l;
        }
    }
    return out;
}

/** Mean angle (degrees) between two normal fields where both exist. */
export function meanAngle(a, b, mask) {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < a.length / 3; i++) {
        if (mask && !mask[i]) continue;
        const d =
            a[i * 3] * b[i * 3] +
            a[i * 3 + 1] * b[i * 3 + 1] +
            a[i * 3 + 2] * b[i * 3 + 2];
        if (!Number.isFinite(d)) continue;
        sum += Math.acos(Math.min(1, Math.max(-1, d)));
        count++;
    }
    return count ? (sum / count) * (180 / Math.PI) : Infinity;
}

/** Shrinks a field by an integer factor (nearest sample, so codes are kept). */
export function shrink(field, width, height, factor, components = 1) {
    const w = Math.max(1, Math.floor(width / factor));
    const h = Math.max(1, Math.floor(height / factor));
    const out = new Float32Array(w * h * components);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const sx = Math.min(width - 1, Math.floor((x + 0.5) * factor));
            const sy = Math.min(height - 1, Math.floor((y + 0.5) * factor));
            for (let c = 0; c < components; c++) {
                out[(y * w + x) * components + c] =
                    field[(sy * width + sx) * components + c];
            }
        }
    }
    return { field: out, width: w, height: h };
}

/** Applies a 3 x 3 matrix (row-major) to every normal of a field. */
export function turnNormals(normals, m) {
    const out = new Float32Array(normals.length);
    for (let i = 0; i < normals.length; i += 3) {
        const [x, y, z] = [normals[i], normals[i + 1], normals[i + 2]];
        out[i] = m[0] * x + m[1] * y + m[2] * z;
        out[i + 1] = m[3] * x + m[4] * y + m[5] * z;
        out[i + 2] = m[6] * x + m[7] * y + m[8] * z;
    }
    return out;
}

/**
 * The nearest orthogonal matrix to `h` (its polar factor), by Newton's
 * iteration X <- (X + X^-T) / 2. Keeps h's handedness.
 */
export function nearestOrthogonal(h) {
    let x = h.slice();
    for (let k = 0; k < 50; k++) {
        const [a, b, c, d, e, f, g, i, j] = x;
        const det =
            a * (e * j - f * i) - b * (d * j - f * g) + c * (d * i - e * g);
        if (!Number.isFinite(det) || Math.abs(det) < 1e-12) break;
        // Inverse transpose = cofactor matrix / det.
        const cof = [
            e * j - f * i,
            -(d * j - f * g),
            d * i - e * g,
            -(b * j - c * i),
            a * j - c * g,
            -(a * i - b * g),
            b * f - c * e,
            -(a * f - c * d),
            a * e - b * d,
        ];
        const next = x.map((v, n) => (v + cof[n] / det) / 2);
        const change = next.reduce((s, v, n) => s + Math.abs(v - x[n]), 0);
        x = next;
        if (change < 1e-10) break;
    }
    return x;
}

const SIGNS = [];
for (const a of [1, -1])
    for (const b of [1, -1]) for (const c of [1, -1]) SIGNS.push([a, b, c]);

/**
 * How the normal map's frame sits against the camera's. Models disagree
 * on the axes' signs (y up or down, z toward the camera or away), and a
 * map can also come back turned a little as a whole (a room seen square
 * on, with its back wall's normals leaning 20 degrees sideways). So: the
 * eight sign choices are tried against the depth map's own normals, then
 * the best is refined to the rotation that brings the two fields closest
 * (orthogonal Procrustes, on the pixels that already roughly agree).
 * Returns the matrix (row-major, camera = matrix * stored), the signs it
 * started from, how far it turns from them, and the mean angle left.
 */
export function orientNormals(normals, depth, width, height, fovDeg = 60) {
    const factor = Math.max(1, Math.round(width / 160));
    const d = shrink(depth, width, height, factor);
    const n = shrink(normals, width, height, factor, 3);
    const fromDepth = depthNormals(
        d.field,
        d.width,
        d.height,
        focalFor(d.width, fovDeg),
    );
    let best = null;
    for (const signs of SIGNS) {
        const error = meanAngle(flipNormals(n.field, signs), fromDepth);
        if (!best || error < best.error) best = { signs, error };
    }
    let m = [best.signs[0], 0, 0, 0, best.signs[1], 0, 0, 0, best.signs[2]];
    for (const limit of [40, 20]) {
        const turned = turnNormals(n.field, m);
        const cos = Math.cos((limit * Math.PI) / 180);
        // h = sum of depthNormal * storedNormal^T over agreeing pixels.
        const h = new Array(9).fill(0);
        let used = 0;
        for (let i = 0; i < fromDepth.length / 3; i++) {
            const q = [
                fromDepth[i * 3],
                fromDepth[i * 3 + 1],
                fromDepth[i * 3 + 2],
            ];
            if (!Number.isFinite(q[0])) continue;
            const t = [turned[i * 3], turned[i * 3 + 1], turned[i * 3 + 2]];
            if (q[0] * t[0] + q[1] * t[1] + q[2] * t[2] < cos) continue;
            const p = [n.field[i * 3], n.field[i * 3 + 1], n.field[i * 3 + 2]];
            for (let r = 0; r < 3; r++)
                for (let c = 0; c < 3; c++) h[r * 3 + c] += q[r] * p[c];
            used++;
        }
        if (used < 50) break;
        m = nearestOrthogonal(h);
    }
    const error = meanAngle(turnNormals(n.field, m), fromDepth);
    const start = [
        best.signs[0],
        0,
        0,
        0,
        best.signs[1],
        0,
        0,
        0,
        best.signs[2],
    ];
    // Angle of the extra turn: trace of start^T * m = 1 + 2 cos(angle).
    let trace = 0;
    for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) trace += start[c * 3 + r] * m[c * 3 + r];
    const turn =
        (Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180) / Math.PI;
    // A turn must earn its place: a small gain is the field of view or
    // noise speaking, not a turned map.
    if (error > best.error - 2)
        return { matrix: start, signs: best.signs, turn: 0, error: best.error };
    return { matrix: m, signs: best.signs, turn, error };
}

/**
 * The field of view and depth offset that make the depth map's shape agree
 * with the normal map. A single picture fixes neither: a wrong field of view
 * bends walls, a wrong offset stretches the scene along the view. Searched
 * on a small copy, coarse then fine.
 */
export function calibrate(normals, depth, width, height, options = {}) {
    const factor = Math.max(1, Math.round(width / 160));
    const d = shrink(depth, width, height, factor);
    const n = shrink(normals, width, height, factor, 3);
    const finite = Array.from(d.field)
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
    const median = finite[Math.floor(finite.length / 2)] || 1;
    const fovs = options.fov ? [options.fov] : [];
    if (!fovs.length) for (let v = 35; v <= 100; v += 5) fovs.push(v);
    const shifts = [];
    if (options.shift !== undefined) shifts.push(options.shift);
    else for (let s = -0.4; s <= 0.4001; s += 0.05) shifts.push(s * median);
    const score = (fov, shift) => {
        const moved = d.field.map((v) => Math.max(0.01, v + shift));
        return meanAngle(
            n.field,
            depthNormals(moved, d.width, d.height, focalFor(d.width, fov)),
        );
    };
    let best = { fov: fovs[0], shift: shifts[0], error: Infinity };
    for (const fov of fovs) {
        for (const shift of shifts) {
            const error = score(fov, shift);
            if (error < best.error) best = { fov, shift, error };
        }
    }
    // One finer pass around the winner.
    if (!options.fov || options.shift === undefined) {
        const around = best;
        for (let df = -4; df <= 4; df += 1) {
            for (let ds = -0.04; ds <= 0.0401; ds += 0.01) {
                const fov = options.fov ?? around.fov + df;
                const shift = options.shift ?? around.shift + ds * median;
                if (fov < 20 || fov > 120) continue;
                const error = score(fov, shift);
                if (error < best.error) best = { fov, shift, error };
            }
        }
    }
    return { ...best, median };
}

/**
 * Log-depth slope a normal implies, per pixel step, along x and y. For a
 * plane n . P = k with P = d r: ln d = ln k - ln(n . r), so
 * d(ln d)/du = -(nx / f) / (n . r) and the same for v with ny. NaN where the
 * surface is seen edge-on and the slope is unbounded.
 */
export function normalSlopes(normals, width, height, f) {
    const cx = width / 2;
    const cy = height / 2;
    const gx = new Float32Array(width * height).fill(NaN);
    const gy = new Float32Array(width * height).fill(NaN);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            const rx = (x + 0.5 - cx) / f;
            const ry = (y + 0.5 - cy) / f;
            const nx = normals[i * 3];
            const ny = normals[i * 3 + 1];
            const nz = normals[i * 3 + 2];
            const dot = nx * rx + ny * ry + nz;
            const rl = Math.hypot(rx, ry, 1);
            if (Math.abs(dot / rl) < 0.08) continue;
            gx[i] = -(nx / f) / dot;
            gy[i] = -(ny / f) / dot;
        }
    }
    return { gx, gy };
}

/**
 * Where depth really steps (an object in front of a wall), as two masks of
 * the edges to a pixel's right and below. A step is a jump in log depth
 * larger than `jump` that the normals do not explain (a slope the normals
 * want but the depth does not show is not a step).
 */
export function findBreaks(logDepth, slopes, width, height, jump = 0.03) {
    const right = new Uint8Array(width * height);
    const down = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            if (x + 1 < width) {
                const obs = logDepth[i + 1] - logDepth[i];
                const g = (slopes.gx[i] + slopes.gx[i + 1]) / 2;
                const expect = Number.isFinite(g) ? g : 0;
                if (
                    !Number.isFinite(obs) ||
                    (Math.abs(obs) > jump && Math.abs(obs - expect) > jump)
                )
                    right[i] = 1;
            }
            if (y + 1 < height) {
                const obs = logDepth[i + width] - logDepth[i];
                const g = (slopes.gy[i] + slopes.gy[i + width]) / 2;
                const expect = Number.isFinite(g) ? g : 0;
                if (
                    !Number.isFinite(obs) ||
                    (Math.abs(obs) > jump && Math.abs(obs - expect) > jump)
                )
                    down[i] = 1;
            }
        }
    }
    return { right, down };
}

/**
 * Screened Poisson in log depth: the solution's slopes follow the normals
 * (weight 1 per edge, 0 across a break), while a weak pull (`screen`) keeps
 * it near the measured depth so distances stay metric. Conjugate gradients
 * with a Jacobi preconditioner; a 1-megapixel map takes a few seconds.
 */
export function refine(depth, normals, width, height, f, options = {}) {
    const screen = options.screen ?? 0.02;
    const iterations = options.iterations ?? 400;
    const n = width * height;
    const l0 = new Float64Array(n);
    const conf = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const ok = Number.isFinite(depth[i]) && depth[i] > 0;
        l0[i] = ok ? Math.log(depth[i]) : 0;
        conf[i] = ok ? (options.confidence ? options.confidence[i] : 1) : 0;
    }
    const slopes = normalSlopes(normals, width, height, f);
    const breaks =
        options.breaks ??
        findBreaks(Float32Array.from(l0), slopes, width, height, options.jump);
    // A x = b, where A = L_w + screen * C and b = div_w(g) + screen * C l0.
    const b = new Float64Array(n);
    const diag = new Float64Array(n);
    const edge = (i, j, g) => {
        // Edge from i to j, wanted slope g = l_j - l_i.
        diag[i] += 1;
        diag[j] += 1;
        b[i] -= g;
        b[j] += g;
    };
    const gR = new Float64Array(n).fill(NaN);
    const gD = new Float64Array(n).fill(NaN);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            if (x + 1 < width && !breaks.right[i]) {
                const g = (slopes.gx[i] + slopes.gx[i + 1]) / 2;
                if (Number.isFinite(g)) {
                    gR[i] = g;
                    edge(i, i + 1, g);
                }
            }
            if (y + 1 < height && !breaks.down[i]) {
                const g = (slopes.gy[i] + slopes.gy[i + width]) / 2;
                if (Number.isFinite(g)) {
                    gD[i] = g;
                    edge(i, i + width, g);
                }
            }
        }
    }
    for (let i = 0; i < n; i++) {
        const c = screen * conf[i] + 1e-6;
        diag[i] += c;
        b[i] += c * l0[i];
    }
    const apply = (v, out) => {
        for (let i = 0; i < n; i++) out[i] = diag[i] * v[i];
        for (let i = 0; i < n; i++) {
            if (!Number.isNaN(gR[i])) {
                out[i] -= v[i + 1];
                out[i + 1] -= v[i];
            }
            if (!Number.isNaN(gD[i])) {
                out[i] -= v[i + width];
                out[i + width] -= v[i];
            }
        }
        return out;
    };
    const x = Float64Array.from(l0);
    const r = new Float64Array(n);
    apply(x, r);
    for (let i = 0; i < n; i++) r[i] = b[i] - r[i];
    const z = new Float64Array(n);
    for (let i = 0; i < n; i++) z[i] = r[i] / diag[i];
    const p = Float64Array.from(z);
    const Ap = new Float64Array(n);
    let rz = 0;
    for (let i = 0; i < n; i++) rz += r[i] * z[i];
    const start = Math.sqrt(r.reduce((s, v) => s + v * v, 0));
    let k = 0;
    for (; k < iterations; k++) {
        apply(p, Ap);
        let pAp = 0;
        for (let i = 0; i < n; i++) pAp += p[i] * Ap[i];
        const alpha = rz / pAp;
        let rr = 0;
        for (let i = 0; i < n; i++) {
            x[i] += alpha * p[i];
            r[i] -= alpha * Ap[i];
            rr += r[i] * r[i];
        }
        if (Math.sqrt(rr) < 1e-6 * start) break;
        let rzNext = 0;
        for (let i = 0; i < n; i++) {
            z[i] = r[i] / diag[i];
            rzNext += r[i] * z[i];
        }
        const beta = rzNext / rz;
        rz = rzNext;
        for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
    }
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++)
        out[i] = conf[i] > 0 || options.fill ? Math.exp(x[i]) : NaN;
    return { depth: out, breaks, iterations: k };
}

/**
 * The whole step: decoded maps in, depth in metres plus the camera that
 * sees it out. `depthImage` and `normalImage` are 8-bit images
 * ({ data, width, height, channels }) of the same size.
 */
export function reconstruct(depthImage, normalImage, options = {}) {
    const { width, height } = depthImage;
    const decoded = decodeDepthImage(depthImage);
    // A pixel far off the colour walk is a blend at an edge: trust it less.
    const confidence = new Float32Array(width * height);
    for (let i = 0; i < confidence.length; i++)
        confidence[i] = decoded.off[i] < 0.08 ? 1 : 0.1;
    const raw = decoded.depth.map((d) =>
        Number.isFinite(d) && d < (options.far ?? 60) ? d : NaN,
    );
    let normals = null;
    let orientation = null;
    let cal = {
        fov: options.fov ?? 60,
        shift: options.shift ?? 0,
        error: null,
    };
    let depth = raw;
    let breaks = null;
    if (normalImage) {
        const stored = decodeNormals(normalImage);
        // The frame and the camera depend on each other: orient with a
        // guess, calibrate, orient again with the found field of view,
        // calibrate again.
        const orient = (fov) =>
            options.normalSigns
                ? {
                      matrix: [
                          options.normalSigns[0],
                          0,
                          0,
                          0,
                          options.normalSigns[1],
                          0,
                          0,
                          0,
                          options.normalSigns[2],
                      ],
                      signs: options.normalSigns,
                      turn: 0,
                      error: null,
                  }
                : orientNormals(stored, raw, width, height, fov);
        orientation = orient(options.fov ?? 60);
        normals = turnNormals(stored, orientation.matrix);
        if (options.calibrate !== false) {
            cal = calibrate(normals, raw, width, height, options);
            if (!options.fov && !options.normalSigns) {
                orientation = orient(cal.fov);
                normals = turnNormals(stored, orientation.matrix);
                cal = calibrate(normals, raw, width, height, options);
            }
        }
        const shifted = raw.map((d) => Math.max(0.01, d + cal.shift));
        if (options.refine !== false) {
            const solved = refine(
                shifted,
                normals,
                width,
                height,
                focalFor(width, cal.fov),
                { ...options, confidence },
            );
            depth = solved.depth;
            breaks = solved.breaks;
        } else depth = shifted;
    }
    return {
        depth,
        normals,
        breaks,
        width,
        height,
        fov: cal.fov,
        focal: focalFor(width, cal.fov),
        shift: cal.shift,
        calibrationError: cal.error,
        normalSigns: orientation?.signs ?? null,
        normalTurn: orientation ? Number(orientation.turn.toFixed(1)) : null,
        orientationError: orientation?.error ?? null,
    };
}
