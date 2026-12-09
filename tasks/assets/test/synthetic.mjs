// A room drawn by ray casting, with the maps a perception model would
// return for it: metric depth on the colour walk and camera-space normals
// (x right, y up, z toward the camera, the usual normal-map convention).
// Lets the reconstruction be checked against known answers.
import { encodeDepthImage } from "../src/hilbert.mjs";
import { focalFor } from "../src/perception.mjs";

/**
 * Camera at (0, eye, 0) looking along +z, pitched down by `pitch` degrees.
 * Room: x in [-w/2, w/2], y in [0, h], z in [-1, depth]; a box sits on the
 * floor. Returns depth (z-distance), normals (camera frame, x right, y down,
 * z forward), and their encoded images.
 */
export function syntheticRoom({
    width = 192,
    height = 144,
    fov = 70,
    pitch = 10,
    room = { w: 6, h: 3, d: 7 },
    box = { x: 0.6, z: 3.5, size: 0.8 },
    eye = 1.6,
} = {}) {
    const f = focalFor(width, fov);
    const cp = Math.cos((pitch * Math.PI) / 180);
    const sp = Math.sin((pitch * Math.PI) / 180);
    // Camera (x right, y down, z forward) to world (x right, y up, z forward).
    const toWorld = ([x, y, z]) => [x, -y * cp - z * sp, y * sp + z * cp];
    const toCam = ([x, y, z]) => {
        // inverse of the rotation above
        return [x, -y * cp + z * sp, -y * sp + z * cp];
    };
    // Planes: [normal (world, facing inward), offset] with n . p = k
    const planes = [
        { n: [0, 1, 0], k: 0 },
        { n: [0, -1, 0], k: -room.h },
        { n: [1, 0, 0], k: -room.w / 2 },
        { n: [-1, 0, 0], k: -room.w / 2 },
        { n: [0, 0, -1], k: -room.d },
        { n: [0, 0, 1], k: -1 },
    ];
    const half = box.size / 2;
    const boxMin = [box.x - half, 0, box.z - half];
    const boxMax = [box.x + half, box.size, box.z + half];
    const depth = new Float32Array(width * height);
    const normals = new Float32Array(width * height * 3);
    const normalImage = new Uint8Array(width * height * 3);
    for (let v = 0; v < height; v++) {
        for (let u = 0; u < width; u++) {
            const rc = [
                (u + 0.5 - width / 2) / f,
                (v + 0.5 - height / 2) / f,
                1,
            ];
            const dir = toWorld(rc);
            const o = [0, eye, 0];
            let best = Infinity;
            let bn = null;
            for (const p of planes) {
                const dn = p.n[0] * dir[0] + p.n[1] * dir[1] + p.n[2] * dir[2];
                if (dn >= 0) continue;
                const t =
                    (p.k - (p.n[0] * o[0] + p.n[1] * o[1] + p.n[2] * o[2])) /
                    dn;
                if (t > 0 && t < best) {
                    best = t;
                    bn = p.n;
                }
            }
            // Box (slab test).
            let tmin = -Infinity;
            let tmax = Infinity;
            let axis = -1;
            for (let a = 0; a < 3; a++) {
                const t1 = (boxMin[a] - o[a]) / dir[a];
                const t2 = (boxMax[a] - o[a]) / dir[a];
                const lo = Math.min(t1, t2);
                if (lo > tmin) {
                    tmin = lo;
                    axis = a;
                }
                tmax = Math.min(tmax, Math.max(t1, t2));
            }
            if (tmin < tmax && tmin > 0 && tmin < best) {
                best = tmin;
                bn = [0, 0, 0];
                bn[axis] = dir[axis] > 0 ? -1 : 1;
            }
            const i = v * width + u;
            depth[i] = best; // rc has z = 1, so t is z-depth
            const nc = toCam(bn);
            normals.set(nc, i * 3);
            // Stored like a normal map: x right, y up, z toward the camera.
            const stored = [nc[0], -nc[1], -nc[2]];
            for (let k = 0; k < 3; k++)
                normalImage[i * 3 + k] = Math.round(
                    (stored[k] * 0.5 + 0.5) * 255,
                );
        }
    }
    return {
        width,
        height,
        fov,
        depth,
        normals,
        depthImage: encodeDepthImage(depth, width, height),
        normalImage: { data: normalImage, width, height, channels: 3 },
    };
}
