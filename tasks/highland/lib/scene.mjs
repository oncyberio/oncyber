// The Highland cottage, in metres: x east, y up, z south (towards where
// the reference photograph was taken). A stone cottage with a slate roof
// and a chimney on its west gable, a timber and tin lean-to along its
// south side, a muddy track past the door with a small parked 4x4, a
// telegraph pole, ferns and bracken, and a spruce and birch wood that
// thickens into a misty glen painted on a far backdrop.
import * as THREE from "three";
import { Builder, gable, noise2, random, rod, wire } from "./parts.mjs";

const n1 = noise2(11);
const n2 = noise2(23);

/** Smoothstep. */
const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

// The track, as points on the ground plane (x, z), from the lower glen in
// the west, past the cottage's door and up into the wood to the north-east.
const TRACK = new THREE.CatmullRomCurve3(
    [
        [-95, 36],
        [-60, 26],
        [-34, 17],
        [-18, 12.5],
        [-6, 10.6],
        [5, 10.2],
        [13, 8.6],
        [19, 3.5],
        [23, -7],
        [26, -24],
        [31, -48],
        [36, -80],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    "centripetal"
);
const TRACK_POINTS = TRACK.getSpacedPoints(600);
export const TRACK_WIDTH = 3.4;

/** Distance on the ground from (x, z) to the track's centre line. */
export function trackDistance(x, z) {
    let best = Infinity;
    for (let i = 1; i < TRACK_POINTS.length; i++) {
        const a = TRACK_POINTS[i - 1];
        const b = TRACK_POINTS[i];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const t = Math.max(
            0,
            Math.min(
                1,
                ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)
            )
        );
        const dx = x - (a.x + abx * t);
        const dz = z - (a.z + abz * t);
        best = Math.min(best, dx * dx + dz * dz);
    }
    return Math.sqrt(best);
}

// The cottage stands on a level pad.
const PAD = { x0: -7.5, x1: 10.5, z0: -6, z1: 8.5 };

function padWeight(x, z) {
    const dx = Math.max(PAD.x0 - x, 0, x - PAD.x1);
    const dz = Math.max(PAD.z0 - z, 0, z - PAD.z1);
    return 1 - smooth(0, 5, Math.hypot(dx, dz));
}

/** Ground height in metres. */
export function height(x, z) {
    let h =
        0.08 * Math.max(0, -z - 7) + // the hillside rises behind the cottage
        0.035 * Math.max(0, z - 12) + // and a little towards the photo's view
        -0.04 * Math.max(0, -x - 12) + // the glen falls away to the west
        0.03 * Math.max(0, x - 14);
    h += 0.55 * n1(x / 9, z / 9) + 0.18 * n2(x / 3.1, z / 3.1);
    // Lumps fade on the pad and in the track's ruts.
    const pad = padWeight(x, z);
    // The pad sits a little below the cottage floors.
    h = h * (1 - pad) - 0.04 * pad;
    const onTrack =
        1 - smooth(TRACK_WIDTH * 0.35, TRACK_WIDTH * 0.9, trackDistance(x, z));
    h -= 0.07 * onTrack;
    return h;
}

const WORLD = 95; // half size of the ground, metres
export const WALK_RADIUS = 38; // the visitor stays within this of the cottage
export const CENTRE = [3, 2];
// Where visitors arrive: about where the photograph was taken from.
export const SPAWN = [-11.5, 19];
const nearSpawn = (x, z, r) => Math.hypot(x - SPAWN[0], z - SPAWN[1]) < r;

function ground(b) {
    const step = 1;
    const n = Math.round((WORLD * 2) / step);
    const g = new THREE.PlaneGeometry(WORLD * 2, WORLD * 2, n, n);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    // UVs in metres: the tile size is given when added.
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
    b.add(g, "floor", { uv: "own", tile: 4.2, floor: true, subdivide: 0 });
}

function track(b) {
    // A ribbon a few centimetres over the ground, mud in the middle fading
    // to clear at both edges (vertex alpha).
    const across = [-1, -0.62, -0.25, 0.25, 0.62, 1];
    const fade = [0, 0.85, 1, 1, 0.85, 0];
    const positions = [];
    const uvs = [];
    const alphas = [];
    const indices = [];
    const pts = TRACK.getSpacedPoints(420);
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)];
        const c = pts[Math.min(pts.length - 1, i + 1)];
        const dir = c.clone().sub(a).normalize();
        const side = new THREE.Vector3(-dir.z, 0, dir.x);
        if (i > 0) run += pts[i].distanceTo(pts[i - 1]);
        across.forEach((s, j) => {
            const x = pts[i].x + side.x * s * TRACK_WIDTH * 0.62;
            const z = pts[i].z + side.z * s * TRACK_WIDTH * 0.62;
            positions.push(x, height(x, z) + 0.035, z);
            uvs.push((s * TRACK_WIDTH * 0.62) / 4 + 0.5, run / 4);
            alphas.push(fade[j]);
        });
        if (i > 0) {
            const r0 = (i - 1) * across.length;
            const r1 = i * across.length;
            // Wound to face up.
            for (let j = 0; j < across.length - 1; j++)
                indices.push(
                    r0 + j,
                    r0 + j + 1,
                    r1 + j,
                    r0 + j + 1,
                    r1 + j + 1,
                    r1 + j
                );
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute("alpha", new THREE.Float32BufferAttribute(alphas, 1));
    g.setIndex(indices);
    g.computeVertexNormals();
    b.add(g, "mud", { uv: "own", tile: 1, occluder: false, subdivide: 0 });
}

// ---------------------------------------------------------------- cottage

const C = {
    x0: -4.5,
    x1: 4.5,
    z0: -2.8,
    z1: 2.8,
    wall: 0.55,
    eave: 2.7,
    ridge: 5.3,
};

/**
 * A straight wall from a to b along x or z, with openings
 * ({ at, width, bottom, top }, `at` along the wall from a).
 */
function wall(
    b,
    axis,
    fixed,
    from,
    to,
    thick,
    low,
    high,
    material,
    openings = []
) {
    const pieces = [];
    const sorted = [...openings].sort((p, q) => p.at - q.at);
    let cursor = from;
    for (const o of sorted) {
        const s = o.at - o.width / 2;
        const e = o.at + o.width / 2;
        if (s > cursor) pieces.push([cursor, s, low, high]);
        if (o.bottom > low) pieces.push([s, e, low, o.bottom]);
        if (o.top < high) pieces.push([s, e, o.top, high]);
        cursor = e;
    }
    if (cursor < to) pieces.push([cursor, to, low, high]);
    for (const [s, e, y0, y1] of pieces) {
        const mid = (s + e) / 2;
        const len = e - s;
        const center =
            axis === "x"
                ? [mid, (y0 + y1) / 2, fixed]
                : [fixed, (y0 + y1) / 2, mid];
        const size =
            axis === "x" ? [len, y1 - y0, thick] : [thick, y1 - y0, len];
        b.box(center, size, material, { collide: true });
    }
}

/** A window: frame, glazing bars, glass and sill, set in a wall. */
function windowIn(
    b,
    axis,
    fixed,
    at,
    width,
    bottom,
    top,
    depth,
    panes = [2, 2]
) {
    const frame = [0.32, 0.33, 0.31];
    const t = 0.07;
    const h = top - bottom;
    const put = (u, y, su, sy, sd, color, material = "solid") => {
        const c = axis === "x" ? [u, y, fixed] : [fixed, y, u];
        const s = axis === "x" ? [su, sy, sd] : [sd, sy, su];
        b.box(c, s, material, { color, uv: "none", subdivide: 0.4 });
    };
    put(at, bottom + t / 2, width, t, depth, frame);
    put(at, top - t / 2, width, t, depth, frame);
    put(at - width / 2 + t / 2, (bottom + top) / 2, t, h, depth, frame);
    put(at + width / 2 - t / 2, (bottom + top) / 2, t, h, depth, frame);
    for (let i = 1; i < panes[0]; i++)
        put(
            at - width / 2 + (width * i) / panes[0],
            (bottom + top) / 2,
            0.035,
            h,
            depth * 0.6,
            frame
        );
    for (let i = 1; i < panes[1]; i++)
        put(at, bottom + (h * i) / panes[1], width, 0.035, depth * 0.6, frame);
    put(
        at,
        (bottom + top) / 2,
        width - t,
        h - t,
        0.01,
        [0.16, 0.19, 0.2],
        "glass"
    );
    // Stone sill
    put(at, bottom - 0.04, width + 0.12, 0.08, depth + 0.16, [0.55, 0.54, 0.5]);
}

function sloped(
    b,
    material,
    x0,
    x1,
    zHigh,
    yHigh,
    zLow,
    yLow,
    thick,
    options = {}
) {
    const dz = zLow - zHigh;
    const dy = yLow - yHigh;
    const len = Math.hypot(dz, dy);
    const angle = Math.atan2(-dy, Math.abs(dz)) * Math.sign(dz);
    const g = new THREE.BoxGeometry(x1 - x0, thick, len);
    return b.place(
        g,
        [(x0 + x1) / 2, (yHigh + yLow) / 2, (zHigh + zLow) / 2],
        material,
        { rx: angle, collide: true, ...options }
    );
}

function cottage(b) {
    const { x0, x1, z0, z1, wall: t, eave, ridge } = C;
    const top = eave;
    // Long walls between the gables.
    wall(b, "x", z0 + t / 2, x0 + t, x1 - t, t, -0.2, top, "stone", [
        { at: -2.1, width: 0.9, bottom: 0.95, top: 1.95 },
        { at: 1.9, width: 0.9, bottom: 0.95, top: 1.95 },
    ]);
    wall(b, "x", z1 - t / 2, x0 + t, x1 - t, t, -0.2, top, "stone", [
        { at: -2.9, width: 1.0, bottom: -0.2, top: 2.05 }, // front door
        { at: -1.35, width: 0.8, bottom: 0.95, top: 1.85 },
        { at: 2.3, width: 1.0, bottom: -0.2, top: 2.0 }, // into the lean-to
    ]);
    // Gables, full depth.
    wall(b, "z", x0 + t / 2, z0, z1, t, -0.2, top, "stone", [
        { at: 1.5, width: 0.6, bottom: 1.1, top: 1.75 },
    ]);
    wall(b, "z", x1 - t / 2, z0, z1, t, -0.2, top, "stone", [
        { at: -1.0, width: 0.8, bottom: 1.0, top: 1.9 },
    ]);
    for (const x of [x0 + t / 2, x1 - t / 2]) {
        b.add(gable(x, t, z1 - z0, top, ridge), "stone", { collide: true });
    }
    windowIn(b, "x", z0 + t / 2, -2.1, 0.9, 0.95, 1.95, t * 0.5);
    windowIn(b, "x", z0 + t / 2, 1.9, 0.9, 0.95, 1.95, t * 0.5);
    windowIn(b, "x", z1 - t / 2, -1.35, 0.8, 0.95, 1.85, t * 0.5);
    windowIn(b, "z", x0 + t / 2, 1.5, 0.6, 1.1, 1.75, t * 0.5, [1, 2]);
    windowIn(b, "z", x1 - t / 2, -1.0, 0.8, 1.0, 1.9, t * 0.5);
    // The front door stands open, swung in against the wall.
    b.box([-3.4 + 0.02, 1.0, z1 - t - 0.5], [0.05, 2.0, 0.95], "cladding", {
        collide: true,
        tile: 1.5,
    });

    // Slate roof: two slopes with overhangs, sarking boards underneath,
    // a ridge, and the roof over the gables.
    const over = 0.35;
    const rx0 = x0 - 0.3;
    const rx1 = x1 + 0.3;
    const eaveY = eave - 0.12;
    for (const side of [1, -1]) {
        const zEdge = side * (z1 + over);
        const yEdge = eaveY - (over * (ridge - eave)) / z1;
        sloped(b, "slate", rx0, rx1, 0, ridge + 0.12, zEdge, yEdge, 0.12, {
            tile: 2,
        });
        sloped(
            b,
            "planks",
            x0 + t,
            x1 - t,
            0,
            ridge - 0.02,
            side * (z1 - t),
            eave - 0.02,
            0.03,
            {
                tile: 1.5,
            }
        );
    }
    b.add(
        rod([rx0, ridge + 0.15, 0], [rx1, ridge + 0.15, 0], 0.09, 0.09, 8),
        "solid",
        {
            color: [0.3, 0.31, 0.33],
            uv: "none",
        }
    );
    // Rafters and a tie beam, seen from inside.
    for (let x = x0 + 1.2; x < x1 - 0.8; x += 1.5) {
        for (const side of [1, -1]) {
            b.add(
                rod(
                    [x, eave - 0.1, side * (z1 - t)],
                    [x, ridge - 0.1, 0],
                    0.06,
                    0.06,
                    4
                ),
                "solid",
                { color: [0.33, 0.26, 0.19], uv: "none" }
            );
        }
        b.box([x, eave - 0.05, 0], [0.12, 0.14, z1 * 2 - t * 2], "solid", {
            color: [0.3, 0.24, 0.18],
            uv: "none",
        });
    }

    // Chimney on the west gable, with two pots.
    b.box([x0 + 0.45, ridge + 0.35, 0], [0.9, 1.9, 1.1], "stone", {
        tile: 1.6,
        collide: true,
    });
    b.box([x0 + 0.45, ridge + 1.33, 0], [1.0, 0.08, 1.2], "solid", {
        color: [0.4, 0.4, 0.38],
        uv: "none",
    });
    for (const z of [-0.25, 0.25])
        b.add(
            rod(
                [x0 + 0.45, ridge + 1.36, z],
                [x0 + 0.45, ridge + 1.75, z],
                0.13,
                0.11,
                10
            ),
            "solid",
            {
                color: [0.55, 0.32, 0.22],
                uv: "none",
            }
        );

    // Inside: flagstone floor, a fireplace on the west gable, a table, a
    // bench, a chair, a shelf, a box bed against the east gable.
    b.box(
        [0, -0.01, 0],
        [x1 - x0 - 2 * t + 0.02, 0.1, z1 - z0 - 2 * t + 0.02],
        "flagstone",
        {
            floor: true,
            tile: 2,
        }
    );
    // Door sill stones level with the floor.
    b.box([-2.9, -0.01, z1 - t / 2], [1.0, 0.1, t], "flagstone", {
        floor: true,
        tile: 2,
    });
    b.box([2.3, -0.01, z1 - t / 2], [1.0, 0.1, t], "flagstone", {
        floor: true,
        tile: 2,
    });
    const fx = x0 + t;
    b.box([fx + 0.25, 1.35, -1.25], [0.5, 2.7, 0.45], "stone", {
        collide: true,
        tile: 1.6,
    });
    b.box([fx + 0.25, 1.35, 0.65], [0.5, 2.7, 0.45], "stone", {
        collide: true,
        tile: 1.6,
    });
    b.box([fx + 0.25, 2.05, -0.3], [0.5, 1.3, 1.45], "stone", {
        collide: true,
        tile: 1.6,
    });
    b.box([fx + 0.4, 0.06, -0.3], [0.8, 0.12, 1.7], "solid", {
        color: [0.36, 0.34, 0.31],
        uv: "none",
    });
    b.box([fx + 0.02, 0.7, -0.3], [0.04, 1.4, 1.45], "solid", {
        color: [0.08, 0.07, 0.06],
        uv: "none",
    });
    // Embers and a couple of logs on the fire.
    b.box([fx + 0.25, 0.16, -0.3], [0.45, 0.06, 0.8], "glow", {
        color: [1.0, 0.42, 0.12],
        uv: "none",
    });
    b.add(
        rod([fx + 0.2, 0.22, -0.6], [fx + 0.32, 0.25, 0.05], 0.07, 0.07, 8),
        "solid",
        {
            color: [0.2, 0.14, 0.1],
            uv: "none",
        }
    );
    b.box([fx + 0.12, 1.42, -0.3], [0.3, 0.08, 1.9], "solid", {
        color: [0.36, 0.27, 0.19],
        uv: "none",
    });
    b.lamps.push({
        position: [fx + 0.55, 0.45, -0.3],
        color: [1.0, 0.55, 0.25],
        power: 2.4,
        range: 7,
    });

    const wood = [0.42, 0.31, 0.2];
    const table = (x, z) => {
        b.box([x, 0.76, z], [1.7, 0.06, 0.85], "planks", {
            collide: true,
            tile: 1.5,
        });
        for (const dx of [-0.75, 0.75])
            for (const dz of [-0.33, 0.33])
                b.box([x + dx, 0.37, z + dz], [0.07, 0.74, 0.07], "solid", {
                    color: wood,
                    uv: "none",
                });
    };
    table(0.2, -0.6);
    b.box([0.2, 0.44, 0.1], [1.5, 0.05, 0.3], "planks", {
        collide: true,
        tile: 1.5,
    });
    for (const dx of [-0.62, 0.62])
        b.box([0.2 + dx, 0.21, 0.1], [0.06, 0.42, 0.26], "solid", {
            color: wood,
            uv: "none",
        });
    // Chair by the fire.
    b.box([-2.4, 0.45, -0.5], [0.45, 0.05, 0.45], "solid", {
        color: wood,
        uv: "none",
        collide: true,
    });
    b.box([-2.62, 0.75, -0.5], [0.05, 0.6, 0.45], "solid", {
        color: wood,
        uv: "none",
    });
    for (const dx of [-0.2, 0.2])
        for (const dz of [-0.2, 0.2])
            b.box([-2.4 + dx, 0.22, -0.5 + dz], [0.04, 0.44, 0.04], "solid", {
                color: wood,
                uv: "none",
            });
    // Box bed along the east gable.
    b.box([x1 - t - 0.5, 0.45, -0.7], [1.0, 0.9, 2.0], "planks", {
        collide: true,
        tile: 1.5,
    });
    b.box([x1 - t - 0.5, 0.92, -0.7], [0.9, 0.12, 1.9], "solid", {
        color: [0.55, 0.5, 0.42],
        uv: "none",
    });
    b.box([x1 - t - 0.5, 1.0, -0.7], [0.92, 0.08, 1.5], "solid", {
        color: [0.42, 0.18, 0.15],
        uv: "none",
    });
    // Shelf with jars on the back wall.
    b.box([-0.6, 1.55, z0 + t + 0.14], [1.6, 0.04, 0.26], "solid", {
        color: wood,
        uv: "none",
    });
    const jars = random(3);
    for (let i = 0; i < 6; i++)
        b.add(
            rod(
                [-1.25 + i * 0.25, 1.57, z0 + t + 0.14],
                [-1.25 + i * 0.25, 1.7 + jars() * 0.1, z0 + t + 0.14],
                0.05,
                0.05,
                8
            ),
            "solid",
            {
                color: [0.25 + jars() * 0.4, 0.3 + jars() * 0.2, 0.25],
                uv: "none",
            }
        );
}

function leanTo(b) {
    const { z1, eave } = C;
    const lx0 = -0.4;
    const lx1 = 7.6;
    const lz0 = z1;
    const lz1 = z1 + 3.0;
    const back = eave - 0.25;
    const front = 2.25;
    const t = 0.1;
    // Floor
    b.box(
        [(lx0 + lx1) / 2, 0.0, (lz0 + lz1) / 2],
        [lx1 - lx0, 0.08, lz1 - lz0],
        "planks",
        {
            floor: true,
            tile: 1.5,
        }
    );
    // Front (south) wall: a boarded base, a long band of windows, a header.
    const winBottom = 0.95;
    const winTop = 1.9;
    wall(b, "x", lz1 - t / 2, lx0, lx1, t, -0.1, front, "cladding", [
        { at: 1.55, width: 3.0, bottom: winBottom, top: winTop },
        { at: 5.6, width: 2.6, bottom: winBottom, top: winTop },
    ]);
    windowIn(b, "x", lz1 - t / 2, 1.55, 3.0, winBottom, winTop, 0.14, [5, 2]);
    windowIn(b, "x", lz1 - t / 2, 5.6, 2.6, winBottom, winTop, 0.14, [4, 2]);
    // Tin sheets nailed over part of the base, as in the photograph.
    b.box([3.6, 0.45, lz1 + 0.01], [1.6, 0.95, 0.03], "corrugated", {
        tile: 1.5,
        collide: true,
    });
    // West end: boarded, a small window.
    const endWall = (x, door) => {
        const ops = door
            ? [{ at: 4.3, width: 1.0, bottom: -0.1, top: 2.0 }]
            : [{ at: 4.3, width: 0.7, bottom: 1.0, top: 1.7 }];
        wall(
            b,
            "z",
            x,
            lz0,
            lz1,
            t,
            -0.1,
            front,
            door ? "corrugated" : "cladding",
            ops
        );
        // The sloped part above the front wall height.
        const shape = new THREE.Shape();
        shape.moveTo(-lz0, front);
        shape.lineTo(-lz1, front);
        shape.lineTo(-lz0, back);
        shape.closePath();
        const g = new THREE.ExtrudeGeometry(shape, {
            depth: t,
            bevelEnabled: false,
        });
        // Shape is in (-z, y); turn it so its first axis runs along z (a
        // rotation, so the faces keep their winding).
        const m = new THREE.Matrix4().set(
            0,
            0,
            1,
            0,
            0,
            1,
            0,
            0,
            -1,
            0,
            0,
            0,
            0,
            0,
            0,
            1
        );
        g.applyMatrix4(m);
        g.translate(x - t / 2, 0, 0);
        b.add(g, door ? "corrugated" : "cladding", {
            collide: true,
            tile: 1.5,
        });
        if (!door) windowIn(b, "z", x, 4.3, 0.7, 1.0, 1.7, 0.14, [2, 2]);
    };
    endWall(lx0 + t / 2, false);
    endWall(lx1 - t / 2, true);
    // East part, past the stone gable: a boarded back wall.
    wall(b, "x", lz0 + t / 2, C.x1, lx1, t, -0.1, back, "cladding");
    // Roof: one slope of tin from under the slate eave to the front.
    sloped(
        b,
        "corrugated",
        lx0 - 0.15,
        lx1 + 0.25,
        lz0 - 0.1,
        back + 0.1,
        lz1 + 0.35,
        front - 0.12,
        0.06,
        {
            tile: 1.5,
        }
    );
    // Posts and a beam inside.
    for (const x of [lx0 + 0.1, 3.55, lx1 - 0.1])
        b.box([x, front / 2, lz1 - 0.15], [0.1, front, 0.1], "solid", {
            color: [0.36, 0.35, 0.33],
            uv: "none",
        });
    // Inside: a potting bench under the windows, tools, a lantern.
    b.box([1.6, 0.85, lz1 - 0.4], [2.8, 0.05, 0.55], "planks", {
        tile: 1.5,
        collide: true,
    });
    for (const x of [0.3, 2.9])
        b.box([x, 0.42, lz1 - 0.4], [0.06, 0.84, 0.5], "solid", {
            color: [0.4, 0.33, 0.25],
            uv: "none",
        });
    const pots = random(9);
    for (let i = 0; i < 7; i++) {
        const x = 0.5 + i * 0.36;
        b.add(
            rod(
                [x, 0.88, lz1 - 0.4],
                [x, 1.0 + pots() * 0.05, lz1 - 0.4],
                0.07,
                0.09,
                10
            ),
            "solid",
            {
                color: [0.6, 0.36, 0.25],
                uv: "none",
            }
        );
    }
    // Lean-to woodstore inside the east end.
    logStack(b, [6.3, 0, lz0 + 0.55], 2.1, 4, 0, 11);
    b.lamps.push({
        position: [3.6, 2.0, lz0 + 1.6],
        color: [1.0, 0.8, 0.55],
        power: 0.9,
        range: 5,
    });
    b.add(
        rod([3.6, 1.82, lz0 + 1.6], [3.6, 2.02, lz0 + 1.6], 0.07, 0.07, 8),
        "glow",
        {
            color: [1.0, 0.78, 0.45],
            uv: "none",
        }
    );
}

/** A stack of split logs along x, `rows` high, centred on `at`. */
function logStack(b, at, length, rows, yaw = 0, seed = 5) {
    const rand = random(seed);
    const r = 0.11;
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at);
    const depth = 0.55;
    for (let row = 0; row < rows; row++) {
        const count = Math.floor(length / (r * 2.05)) - (row % 2);
        for (let i = 0; i < count; i++) {
            const x = -length / 2 + r * 1.03 + i * r * 2.05 + (row % 2) * r;
            const y = r + row * r * 1.8;
            const g = rod(
                [x, y, -depth / 2],
                [x, y, depth / 2],
                r * (0.85 + rand() * 0.3),
                undefined,
                7
            );
            g.applyMatrix4(m);
            const tone = 0.75 + rand() * 0.35;
            b.add(g, "solid", {
                color: [0.48 * tone, 0.36 * tone, 0.24 * tone],
                uv: "none",
                subdivide: 0,
            });
        }
    }
    const size = [length + 0.1, rows * r * 1.8 + r, depth];
    const c = new THREE.Vector3(0, size[1] / 2, 0).applyMatrix4(m);
    b.collide(c.toArray(), size, yaw);
}

// ---------------------------------------------------------------- the 4x4

/**
 * A small, old, open-top utility 4x4 in faded olive, muddy to the doors:
 * our own design, about 3.3 m long.
 */
function vehicle(b, position, yaw) {
    const ground = height(position[0], position[1]);
    const m = new THREE.Matrix4().compose(
        new THREE.Vector3(position[0], ground, position[1]),
        new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0),
            yaw
        ),
        new THREE.Vector3(1, 1, 1)
    );
    const olive = [0.32, 0.34, 0.22];
    const dark = [0.07, 0.07, 0.07];
    const canvas = [0.26, 0.24, 0.18];
    const steel = [0.28, 0.28, 0.27];
    const put = (center, size, color, material = "solid") =>
        b.box(center, size, material, {
            color,
            uv: "none",
            matrix: m,
            subdivide: 0.35,
            mud: true,
            groundY: ground,
        });
    const tube = (a, c, r, color, segments = 8) => {
        const g = rod(a, c, r, r, segments);
        g.applyMatrix4(m);
        b.add(g, "solid", {
            color,
            uv: "none",
            subdivide: 0.35,
            mud: true,
            groundY: ground,
        });
    };
    const R = 0.37;
    const W = 0.28;
    const track = 0.68;
    const wheelbase = 1.0;
    // Wheels: tyre, hub.
    for (const x of [-wheelbase, wheelbase]) {
        for (const s of [-1, 1]) {
            const z = s * track;
            tube([x, R, z - W / 2], [x, R, z + W / 2], R, dark, 18);
            tube(
                [x, R, z + s * (W / 2)],
                [x, R, z + s * (W / 2 + 0.01)],
                R * 0.55,
                olive,
                12
            );
        }
    }
    // Frame and axles.
    put([0, 0.48, 0], [2.9, 0.12, 0.9], dark);
    tube([-wheelbase, R, -track], [-wheelbase, R, track], 0.05, dark);
    tube([wheelbase, R, -track], [wheelbase, R, track], 0.05, dark);
    // Rear tub with flat sides, a rounded rear and a tailgate seam.
    put([-0.45, 0.82, 0], [2.0, 0.56, 1.42], olive);
    // Bonnet, sloping a little, and its side panels.
    put([1.05, 0.86, 0], [1.05, 0.5, 1.18], olive);
    b.place(new THREE.BoxGeometry(1.08, 0.05, 1.2), [1.05, 1.11, 0], "solid", {
        color: olive,
        uv: "none",
        rz: -0.04,
        matrix: m,
        mud: true,
        groundY: ground,
    });
    // Flat wings over the front wheels, and steps along the sides.
    for (const s of [-1, 1]) {
        put([1.05, 0.78, s * 0.72], [1.05, 0.04, 0.32], olive);
        put([0.25, 0.55, s * 0.74], [0.6, 0.04, 0.22], dark);
        put([-1.0, 1.1, s * 0.66], [0.85, 0.04, 0.12], olive); // rear wheel arch lip
    }
    // Front panel: a mesh of horizontal bars, round lamps, a bumper.
    put([1.59, 0.82, 0], [0.04, 0.48, 1.12], olive);
    for (let i = 0; i < 4; i++)
        put([1.615, 0.66 + i * 0.09, 0], [0.02, 0.035, 0.62], dark);
    for (const s of [-1, 1]) {
        tube([1.6, 0.92, s * 0.43], [1.66, 0.92, s * 0.43], 0.085, steel, 14);
        const lens = rod(
            [1.66, 0.92, s * 0.43],
            [1.665, 0.92, s * 0.43],
            0.07,
            0.07,
            14
        );
        lens.applyMatrix4(m);
        b.add(lens, "glow", { color: [0.85, 0.83, 0.7], uv: "none" });
    }
    put([1.72, 0.5, 0], [0.12, 0.14, 1.5], dark);
    // Folding windscreen frame with glass.
    const wx = 0.5;
    tube([wx, 1.12, -0.66], [wx, 1.58, -0.66], 0.03, olive);
    tube([wx, 1.12, 0.66], [wx, 1.58, 0.66], 0.03, olive);
    tube([wx, 1.58, -0.66], [wx, 1.58, 0.66], 0.03, olive);
    tube([wx, 1.12, -0.66], [wx, 1.12, 0.66], 0.03, olive);
    const glass = new THREE.BoxGeometry(0.01, 0.42, 1.28);
    b.place(glass, [wx, 1.35, 0], "glass", {
        color: [0.2, 0.22, 0.22],
        uv: "none",
        matrix: m,
    });
    // Seats, steering wheel, roll bar, spare wheel, jerrycan.
    for (const s of [-1, 1]) {
        put([-0.05, 0.98, s * 0.33], [0.5, 0.12, 0.46], canvas);
        put([-0.28, 1.25, s * 0.33], [0.1, 0.5, 0.46], canvas);
    }
    put([-0.85, 1.02, 0], [0.6, 0.08, 1.3], canvas);
    const wheel = new THREE.TorusGeometry(0.19, 0.022, 6, 18);
    wheel.rotateY(Math.PI / 2);
    wheel.rotateZ(0.5);
    b.place(wheel, [0.28, 1.32, 0.33], "solid", {
        color: dark,
        uv: "none",
        matrix: m,
    });
    tube([0.4, 1.1, 0.33], [0.28, 1.32, 0.33], 0.025, dark);
    for (const s of [-1, 1])
        tube([-0.75, 1.1, s * 0.64], [-0.75, 1.9, s * 0.64], 0.035, steel);
    tube([-0.75, 1.9, -0.64], [-0.75, 1.9, 0.64], 0.035, steel);
    tube([-1.5, 0.95, 0.2], [-1.62, 0.95, 0.2], R * 0.95, dark, 18);
    put([-1.48, 0.86, -0.42], [0.12, 0.4, 0.28], [0.25, 0.3, 0.2]);
    // The visitor can't walk through it, or stand on the bonnet.
    const c = new THREE.Vector3(0.05, 0.9, 0).applyMatrix4(m);
    b.collide(c.toArray(), [3.5, 1.8, 1.65], yaw);
}

// ---------------------------------------------------------------- outside

function pole(b) {
    const x = -7.2;
    const z = 4.2;
    const y = height(x, z);
    const top = y + 8.4;
    b.add(rod([x, y - 0.3, z], [x, top, z], 0.15, 0.12, 12), "solid", {
        color: [0.25, 0.2, 0.15],
        uv: "none",
    });
    b.collide([x, y + 1.5, z], [0.35, 3, 0.35]);
    b.box([x, top - 0.35, z], [0.12, 0.1, 1.4], "solid", {
        color: [0.25, 0.2, 0.15],
        uv: "none",
    });
    const ends = [-0.6, 0, 0.6].map((dz) => [x, top - 0.25, z + dz]);
    for (const e of ends)
        b.add(
            rod(
                [e[0], e[1] - 0.05, e[2]],
                [e[0], e[1] + 0.1, e[2]],
                0.04,
                0.03,
                8
            ),
            "solid",
            {
                color: [0.7, 0.7, 0.68],
                uv: "none",
            }
        );
    const wireColor = [0.08, 0.08, 0.08];
    // Down the glen, and one line to the cottage's west gable.
    for (const [i, e] of ends.entries()) {
        b.add(
            wire(e, [-62, height(-62, 28) + 8.2, 28 + i * 0.6], 2.4),
            "solid",
            {
                color: wireColor,
                uv: "none",
                occluder: false,
                subdivide: 0,
            }
        );
        b.add(
            wire(e, [20, height(20, -40) + 8.2, -40 + i * 0.6], 2.8),
            "solid",
            {
                color: wireColor,
                uv: "none",
                occluder: false,
                subdivide: 0,
            }
        );
    }
    b.add(wire(ends[2], [C.x0 - 0.05, C.eave + 1.2, 1.4], 0.35), "solid", {
        color: wireColor,
        uv: "none",
        occluder: false,
        subdivide: 0,
    });
}

function inClearing(x, z, margin = 0) {
    // Around the cottage, its lean-to, the woodpile and the jeep.
    const dx = (x - 2.5) / (12.5 + margin);
    const dz = (z - 2.5) / (10 + margin);
    return dx * dx + dz * dz < 1;
}

function onFootprint(x, z, margin = 0.4) {
    return (
        x > C.x0 - margin - 0.3 &&
        x < 7.9 + margin &&
        z > C.z0 - margin - 0.3 &&
        z < C.z1 + 3.4 + margin
    );
}

function forest(b) {
    const rand = random(42);
    const placed = [];
    const far = (x, z, d) =>
        placed.every(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 > d * d);
    const [cx, cz] = CENTRE;
    // Big trees the visitor walks among, with real trunks.
    const feature = [
        [-10.5, 9.6, 24],
        [-7.8, 12.8, 26],
        [-14.6, 6.2, 22],
        [-12.8, 15.5, 25],
        [-17.5, 11, 21],
    ];
    const tree = (x, z, h, near) => {
        const y = height(x, z) - 0.15;
        const w = h * 0.27;
        const yaw = rand() * Math.PI;
        if (near) {
            const r = 0.18 + h * 0.012;
            b.add(
                rod(
                    [x, y - 0.3, z],
                    [x, y + h * 0.62, z],
                    r * 1.25,
                    r * 0.45,
                    12
                ),
                "bark",
                {
                    uv: "own",
                    tile: 1,
                    subdivide: 1.2,
                }
            );
            // Root flare.
            b.add(
                rod([x, y - 0.2, z], [x, y + 0.6, z], r * 1.9, r * 1.2, 12),
                "bark",
                {
                    uv: "own",
                    tile: 1,
                    subdivide: 0.8,
                }
            );
            b.collide([x, y + 1.5, z], [r * 2.2, 3, r * 2.2]);
        }
        b.card("spruce", [x, y, z], w, h, { planes: near ? 3 : 2, yaw });
        // The crown shades the ground below it in the bake.
        const crown = new THREE.ConeGeometry(w * 0.42, h * 0.75, 7, 1, true);
        crown.translate(x, y + h * 0.25 + h * 0.375, z);
        b.shades.push(crown);
        placed.push([x, z]);
    };
    for (const [x, z, h] of feature) tree(x, z, h, true);
    // The wood around the clearing.
    for (let tries = 0; tries < 20000 && placed.length < 520; tries++) {
        const a = rand() * Math.PI * 2;
        const r = 6 + Math.sqrt(rand()) * 84;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (Math.abs(x) > WORLD - 3 || Math.abs(z) > WORLD - 3) continue;
        if (inClearing(x, z)) continue;
        if (nearSpawn(x, z, 4)) continue;
        if (trackDistance(x, z) < TRACK_WIDTH * 0.75 + 0.8) continue;
        const near = r < WALK_RADIUS + 4;
        const spacing = near ? 5.4 : 3.6;
        if (!far(x, z, spacing)) continue;
        // Birches on the east side, as in the photograph.
        if (x > 9 && rand() < 0.33) {
            const y = height(x, z) - 0.1;
            const h = 11 + rand() * 6;
            b.card("birch", [x, y, z], h * 0.25, h, {
                planes: 2,
                yaw: rand() * Math.PI,
            });
            if (near) {
                b.add(
                    rod([x, y - 0.2, z], [x, y + h * 0.5, z], 0.13, 0.05, 8),
                    "solid",
                    {
                        color: [0.82, 0.8, 0.76],
                        uv: "none",
                    }
                );
                b.collide([x, y + 1.5, z], [0.3, 3, 0.3]);
            }
            const crown = new THREE.ConeGeometry(h * 0.1, h * 0.55, 6, 1, true);
            crown.translate(x, y + h * 0.65, z);
            b.shades.push(crown);
            placed.push([x, z]);
            continue;
        }
        tree(x, z, 17 + rand() * 11, near);
    }
    // Young spruces in the clearing's edge.
    const saplings = [
        [12.5, 9.8, 2.4],
        [-4.5, 13.5, 1.6],
        [15.5, 1, 2.1],
        [-9, -6, 2.6],
        [10, -6.5, 1.8],
        [6, 13.8, 1.5],
    ];
    for (const [x, z, h] of saplings) {
        b.card("sapling", [x, height(x, z) - 0.05, z], h * 0.7, h, {
            planes: 3,
            yaw: rand(),
        });
        b.collide([x, height(x, z) + 0.8, z], [0.5, 1.6, 0.5]);
    }
    return placed;
}

function undergrowth(b, trees) {
    const rand = random(77);
    const [cx, cz] = CENTRE;
    let count = 0;
    for (let tries = 0; tries < 30000 && count < 1100; tries++) {
        const a = rand() * Math.PI * 2;
        const r = 2 + Math.sqrt(rand()) * 52;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (onFootprint(x, z, 0.8)) continue;
        if (nearSpawn(x, z, 1.5)) continue;
        if (trackDistance(x, z) < TRACK_WIDTH * 0.62) continue;
        // Keep the way to the doors and round the jeep open.
        if (Math.hypot(x + 2.9, z - 4.2) < 2.2) continue;
        if (Math.hypot(x - 8.6, z - 4.3) < 1.6) continue;
        if (Math.hypot(x - 9.2, z - 9.3) < 3) continue;
        if (Math.hypot(x + 7.2, z - 4.2) < 0.6) continue;
        // Thinner close to the cottage.
        if (inClearing(x, z, -4) && rand() < 0.6) continue;
        const dead = rand() < (x < 0 ? 0.62 : 0.45);
        const h = (dead ? 0.7 : 0.75) + rand() * 0.6;
        const ratio = dead ? 1.23 : 1.02;
        b.card(
            dead ? "bracken" : "fern",
            [x, height(x, z) - 0.04, z],
            h * ratio,
            h,
            {
                planes: 3,
                yaw: rand() * Math.PI,
            }
        );
        count++;
    }
    return count;
}

function woodpiles(b) {
    // Against the lean-to front, and a heap by the east end.
    logStack(b, [6.0, height(6, 6.35), 6.35], 2.0, 4, 0, 21);
    logStack(b, [8.5, height(8.5, 4.6), 4.6], 1.2, 3, Math.PI / 2, 33);
    // A couple of old pallets and a crate leaning on the wall.
    b.box([8.0, 0.55, 6.0], [0.08, 1.1, 1.0], "cladding", {
        yaw: 0.25,
        tile: 1.5,
        collide: true,
    });
    b.box([-1.2, 0.25, 6.3], [0.6, 0.5, 0.45], "planks", {
        tile: 1.5,
        collide: true,
        yaw: 0.3,
    });
}

function boundary(b) {
    // Invisible walls on a circle keep the visitor inside the wood; the
    // trees beyond them read as the forest going on.
    const [cx, cz] = CENTRE;
    const sides = 36;
    for (let i = 0; i < sides; i++) {
        const a = ((i + 0.5) / sides) * Math.PI * 2;
        const x = cx + Math.cos(a) * WALK_RADIUS;
        const z = cz + Math.sin(a) * WALK_RADIUS;
        const len = ((2 * Math.PI * WALK_RADIUS) / sides) * 1.08;
        b.colliders.push({
            center: [x, height(x, z) + 5, z],
            size: [1, 14, len],
            yaw: -a,
        });
    }
}

function backdrop(b) {
    const radius = 170;
    const h = (2 * Math.PI * radius) / 4; // the panorama is 4:1
    const g = new THREE.CylinderGeometry(radius, radius, h, 96, 1, true);
    // Inside faces, image the right way round.
    g.scale(-1, 1, 1);
    // The image's middle is its horizon: put it a little above eye level
    // as seen from the cottage (the glen floor is lower to the west).
    g.translate(CENTRE[0], 4 + h * 0.06, CENTRE[1]);
    b.add(g, "glen", {
        uv: "own",
        tile: 1,
        occluder: false,
        subdivide: 0,
        backdrop: true,
    });
}

/** Builds every part of the scene. */
export function buildScene() {
    const b = new Builder();
    ground(b);
    track(b);
    cottage(b);
    leanTo(b);
    woodpiles(b);
    vehicle(b, [9.4, 9.15], Math.PI + 0.17);
    pole(b);
    const trees = forest(b);
    const plants = undergrowth(b, trees);
    boundary(b);
    backdrop(b);
    return {
        builder: b,
        stats: { trees: trees.length, plants },
        // Where a visitor arrives: where the photograph was taken from,
        // looking at the cottage.
        spawn: { x: SPAWN[0], z: SPAWN[1], lookAt: [1.5, 1.5] },
    };
}
