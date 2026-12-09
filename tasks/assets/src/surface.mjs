// Surface maps for a picture-built scene, so it answers to light: fine
// relief as a tangent-space normal map, and roughness packed for glTF.

/**
 * The fine relief in a field of camera-space normals (x right, y down, z
 * forward, pointing at the camera) as a tangent-space normal map (glTF:
 * x along the picture's right, y along its up, z out of the surface).
 *
 * Broad shape is left to the mesh: each normal is measured against the
 * mean of the normals around it that face roughly its own way (within
 * about 45 degrees, `reach` pixels around). So a wall that the mesh
 * already tilts isn't tilted twice, the floor does not bleed into the
 * wall at their corner, and where the perception model and the depth
 * disagree about a whole surface, the mesh wins.
 */
export function detailNormalMap(normals, width, height, reach) {
    const count = width * height;
    // The surroundings, worked out on a grid one cell per `step` pixels.
    const step = Math.max(1, Math.round(width / 256));
    const gw = Math.ceil(width / step);
    const gh = Math.ceil(height / step);
    const r = Math.max(2, Math.round((reach ?? width / 40) / step));
    const cell = new Float32Array(gw * gh * 3);
    for (let y = 0; y < gh; y++)
        for (let x = 0; x < gw; x++) {
            const i =
                Math.min(height - 1, y * step + (step >> 1)) * width +
                Math.min(width - 1, x * step + (step >> 1));
            for (let k = 0; k < 3; k++) {
                const v = normals[i * 3 + k];
                cell[(y * gw + x) * 3 + k] = Number.isFinite(v) ? v : NaN;
            }
        }
    const around = new Float32Array(gw * gh * 3);
    for (let y = 0; y < gh; y++)
        for (let x = 0; x < gw; x++) {
            const c = (y * gw + x) * 3;
            if (Number.isNaN(cell[c])) {
                around[c] = NaN;
                continue;
            }
            const sum = [0, 0, 0];
            for (let dy = -r; dy <= r; dy++) {
                const yy = y + dy;
                if (yy < 0 || yy >= gh) continue;
                for (let dx = -r; dx <= r; dx++) {
                    const xx = x + dx;
                    if (xx < 0 || xx >= gw) continue;
                    const o = (yy * gw + xx) * 3;
                    const d =
                        cell[c] * cell[o] +
                        cell[c + 1] * cell[o + 1] +
                        cell[c + 2] * cell[o + 2];
                    if (!(d > 0.7)) continue;
                    sum[0] += cell[o];
                    sum[1] += cell[o + 1];
                    sum[2] += cell[o + 2];
                }
            }
            const l = Math.hypot(...sum) || 1;
            for (let k = 0; k < 3; k++) around[c + k] = sum[k] / l;
        }
    const out = new Uint8Array(count * 3);
    for (let i = 0; i < count; i++) {
        const n = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]];
        let tangent = [0, 0, 1];
        if (n.every(Number.isFinite)) {
            // Of the cells next to this pixel, the one facing most its way.
            const px = i % width;
            const py = (i - px) / width;
            const gx = Math.min(
                gw - 2,
                Math.max(0, Math.floor(px / step - 0.5))
            );
            const gy = Math.min(
                gh - 2,
                Math.max(0, Math.floor(py / step - 0.5))
            );
            let b = null;
            let most = -2;
            for (let dy = 0; dy < 2; dy++)
                for (let dx = 0; dx < 2; dx++) {
                    const c = ((gy + dy) * gw + gx + dx) * 3;
                    if (Number.isNaN(around[c])) continue;
                    const d =
                        n[0] * around[c] +
                        n[1] * around[c + 1] +
                        n[2] * around[c + 2];
                    if (d > most) {
                        most = d;
                        b = [around[c], around[c + 1], around[c + 2]];
                    }
                }
            if (b) {
                // The picture's right, laid on the surface, and its up.
                const d = b[0];
                let t = [1 - d * b[0], -d * b[1], -d * b[2]];
                const tl = Math.hypot(...t);
                if (tl > 1e-3) {
                    t = t.map((v) => v / tl);
                    const u = [
                        b[1] * t[2] - b[2] * t[1],
                        b[2] * t[0] - b[0] * t[2],
                        b[0] * t[1] - b[1] * t[0],
                    ];
                    const x = n[0] * t[0] + n[1] * t[1] + n[2] * t[2];
                    const y = n[0] * u[0] + n[1] * u[1] + n[2] * u[2];
                    const z = n[0] * b[0] + n[1] * b[1] + n[2] * b[2];
                    // Turned further than that from its surroundings, it
                    // is an edge between two surfaces: the mesh has it.
                    if (z > 0.5) {
                        const l = Math.hypot(x, y, z);
                        tangent = [x / l, y / l, z / l];
                    }
                }
            }
        }
        for (let k = 0; k < 3; k++)
            out[i * 3 + k] = Math.round((tangent[k] * 0.5 + 0.5) * 255);
    }
    return out;
}

/** glTF's packing from a grey roughness picture: occlusion 1, roughness, no metal. */
export function ormFromRoughness(grey) {
    const out = new Uint8Array(grey.length * 3);
    for (let i = 0; i < grey.length; i++) {
        out[i * 3] = 255;
        out[i * 3 + 1] = Math.max(20, grey[i]);
        out[i * 3 + 2] = 0;
    }
    return out;
}
