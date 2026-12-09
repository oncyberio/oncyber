// Depth in metres to a triangle mesh, in glTF's frame (x right, y up,
// z toward the viewer; metres).
//
// Every `stride`-th pixel becomes a vertex. A grid cell becomes two
// triangles unless it straddles a real step in depth (a break from
// perception.mjs, or a triangle seen almost edge-on, which is what a
// rubber sheet between a chair and the wall behind it looks like).

/** Pixel to camera-frame point (x right, y down, z forward). */
function cameraPoint(x, y, d, width, height, f) {
    return [
        ((x + 0.5 - width / 2) / f) * d,
        ((y + 0.5 - height / 2) / f) * d,
        d,
    ];
}

/** True when a break crosses the cell from (x0, y0) to (x1, y1), inclusive. */
function cellBroken(breaks, width, x0, y0, x1, y1) {
    if (!breaks) return false;
    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const i = y * width + x;
            if (x < x1 && breaks.right[i]) return true;
            if (y < y1 && breaks.down[i]) return true;
        }
    }
    return false;
}

/**
 * @param {object} scene  reconstruct()'s result: depth, normals, breaks,
 *                        width, height, focal
 * @param {object} options stride (pixels per vertex, default so the long
 *                        side has about 384 vertices), grazing (cosine
 *                        under which a triangle is dropped, default 0.06),
 *                        mask (Uint8Array, 1 = keep the pixel)
 */
export function gridMesh(scene, options = {}) {
    const { depth, normals, breaks, width, height, focal } = scene;
    const stride =
        options.stride ??
        Math.max(1, Math.round(Math.max(width, height) / 384));
    const grazing = options.grazing ?? 0.06;
    const cols = Math.floor((width - 1) / stride) + 1;
    const rows = Math.floor((height - 1) / stride) + 1;
    const index = new Int32Array(cols * rows).fill(-1);
    const positions = [];
    const norms = [];
    const uvs = [];
    const cam = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x = c * stride;
            const y = r * stride;
            const i = y * width + x;
            const d = depth[i];
            if (!(d > 0) || !Number.isFinite(d)) continue;
            if (options.mask && !options.mask[i]) continue;
            const p = cameraPoint(x, y, d, width, height, focal);
            index[r * cols + c] = positions.length / 3;
            cam.push(p);
            positions.push(p[0], -p[1], -p[2]);
            if (normals) {
                norms.push(
                    normals[i * 3],
                    -normals[i * 3 + 1],
                    -normals[i * 3 + 2],
                );
            }
            uvs.push((x + 0.5) / width, (y + 0.5) / height);
        }
    }
    const indices = [];
    let dropped = 0;
    const keep = (a, b, c) => {
        const A = cam[a];
        const B = cam[b];
        const C = cam[c];
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [
            u[1] * v[2] - u[2] * v[1],
            u[2] * v[0] - u[0] * v[2],
            u[0] * v[1] - u[1] * v[0],
        ];
        const m = [
            (A[0] + B[0] + C[0]) / 3,
            (A[1] + B[1] + C[1]) / 3,
            (A[2] + B[2] + C[2]) / 3,
        ];
        const cos =
            Math.abs(n[0] * m[0] + n[1] * m[1] + n[2] * m[2]) /
            (Math.hypot(...n) * Math.hypot(...m) || 1);
        return cos >= grazing;
    };
    for (let r = 0; r + 1 < rows; r++) {
        for (let c = 0; c + 1 < cols; c++) {
            const a = index[r * cols + c];
            const b = index[r * cols + c + 1];
            const d = index[(r + 1) * cols + c];
            const e = index[(r + 1) * cols + c + 1];
            if (
                cellBroken(
                    breaks,
                    width,
                    c * stride,
                    r * stride,
                    Math.min(width - 1, (c + 1) * stride),
                    Math.min(height - 1, (r + 1) * stride),
                )
            ) {
                dropped += 2;
                continue;
            }
            // Counter-clockwise seen from the camera, in glTF's frame.
            for (const [p, q, s] of [
                [a, d, b],
                [b, d, e],
            ]) {
                if (p < 0 || q < 0 || s < 0) continue;
                if (keep(p, q, s)) indices.push(p, q, s);
                else dropped++;
            }
        }
    }
    return {
        positions: Float32Array.from(positions),
        normals: normals ? Float32Array.from(norms) : null,
        uvs: Float32Array.from(uvs),
        indices: Uint32Array.from(indices),
        stride,
        dropped,
    };
}

/**
 * Finds the floor (the largest group of up-facing points near the lowest
 * height) and turns the mesh so the floor is y = 0 and faces +y. Returns
 * null when no floor is seen; the mesh is then left as the camera saw it.
 */
export function levelOnFloor(mesh, options = {}) {
    const { positions, normals } = mesh;
    if (!normals) return null;
    // Only the first `floorFrom` vertices are searched for the floor (a
    // background layer joined after them is turned along without voting).
    const search = options.floorFrom ?? positions.length / 3;
    const up = [];
    for (let i = 0; i < search; i++) {
        if (normals[i * 3 + 1] > (options.upCos ?? 0.85)) up.push(i);
    }
    if (up.length < (options.minPoints ?? 200)) return null;
    // The floor is the lowest broad layer of up-facing points; table tops
    // are up-facing too, so take the lowest third by height.
    up.sort((a, b) => positions[a * 3 + 1] - positions[b * 3 + 1]);
    const floor = up.slice(0, Math.max(50, Math.floor(up.length / 3)));
    let n = [0, 0, 0];
    let c = [0, 0, 0];
    for (const i of floor) {
        for (let k = 0; k < 3; k++) {
            n[k] += normals[i * 3 + k];
            c[k] += positions[i * 3 + k];
        }
    }
    const nl = Math.hypot(...n);
    n = n.map((v) => v / nl);
    c = c.map((v) => v / floor.length);
    // Rotation taking n to +y (Rodrigues about n x y).
    const axis = [-n[2], 0, n[0]];
    const s = Math.hypot(...axis);
    const cos = n[1];
    const rotate = (v) => {
        if (s < 1e-9) return v;
        const k = axis.map((a) => a / s);
        const dot = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
        const cr = [
            k[1] * v[2] - k[2] * v[1],
            k[2] * v[0] - k[0] * v[2],
            k[0] * v[1] - k[1] * v[0],
        ];
        return [0, 1, 2].map(
            (j) => v[j] * cos + cr[j] * s + k[j] * dot * (1 - cos),
        );
    };
    const height = rotate(c)[1];
    for (let i = 0; i < positions.length / 3; i++) {
        const p = rotate([
            positions[i * 3],
            positions[i * 3 + 1],
            positions[i * 3 + 2],
        ]);
        positions[i * 3] = p[0];
        positions[i * 3 + 1] = p[1] - height;
        positions[i * 3 + 2] = p[2];
        const q = rotate([
            normals[i * 3],
            normals[i * 3 + 1],
            normals[i * 3 + 2],
        ]);
        normals[i * 3] = q[0];
        normals[i * 3 + 1] = q[1];
        normals[i * 3 + 2] = q[2];
    }
    const tilt = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
    return { tilt, cameraHeight: -height, floorPoints: floor.length };
}

/** Axis-aligned bounds of a position array. */
export function bounds(positions) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], positions[i + k]);
            max[k] = Math.max(max[k], positions[i + k]);
        }
    }
    return { min, max, size: max.map((v, k) => v - min[k]) };
}
