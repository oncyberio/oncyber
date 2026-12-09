// Pieces and objects written as three.js code. A script is an ES module
// whose default export takes the helpers below and returns what it built:
// a BufferGeometry, a Mesh, a Group, or a list of them.
//
//   export default ({ THREE, box, cut, join, at }) =>
//       cut(box([1.2, 0.1, 0.6], { bevel: 0.01 }),
//           ...[0, 1, 2, 3, 4, 5, 6].map((i) =>
//               at(box([0.08, 0.2, 0.45]), [i * 0.16 - 0.48, 0, 0])));
//
// Units are metres, y up, the object centred on the origin (or standing on
// it). The result is flattened to one triangle list, every transform
// applied; the kit then gives it hotspot UVs and normals, so the script
// only writes shape, plus which parts are round (`smooth`; the round
// helpers already are) and which emit light (`glow`).
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
    ADDITION,
    Brush,
    Evaluator,
    INTERSECTION,
    SUBTRACTION,
} from "three-bvh-csg/src/index.js";
import { bevelBox, triangulate } from "./shapes.mjs";

/** A BufferGeometry from a flat triangle list. */
function geometryOf(positions) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    return g;
}

// What a part carries besides its shape: `uv` (the surface's own
// around-and-along coordinates, where three.js gives them), `smooth` (a
// crease angle in degrees, 0 for flat shading) and `glow` (the colour it
// emits, black for none).
const CARRIED = { uv: 2, smooth: 1, glow: 3 };

/** Anything a script returns, as one non-indexed geometry with transforms applied. */
export function flatten(thing) {
    const parts = [];
    const add = (geometry, matrix) => {
        const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        for (const name of Object.keys(g.attributes))
            if (name !== "position" && !(name in CARRIED))
                g.deleteAttribute(name);
        const count = g.attributes.position.count;
        for (const [name, size] of Object.entries(CARRIED))
            if (!g.attributes[name])
                g.setAttribute(
                    name,
                    new THREE.BufferAttribute(
                        new Float32Array(count * size),
                        size
                    )
                );
        if (matrix) g.applyMatrix4(matrix);
        parts.push(g);
    };
    const visit = (t) => {
        if (!t) return;
        if (Array.isArray(t)) return t.forEach(visit);
        if (t.isBufferGeometry) return add(t);
        if (t.isObject3D) {
            t.updateWorldMatrix(true, true);
            t.traverse((o) => {
                if (o.isMesh && o.geometry) add(o.geometry, o.matrixWorld);
            });
            return;
        }
        throw new Error(
            "a script returns a BufferGeometry, a Mesh, a Group or a list of them"
        );
    };
    visit(thing);
    if (!parts.length) throw new Error("the script built nothing");
    return parts.length === 1 ? parts[0] : mergeGeometries(parts);
}

/** A copy of `thing` with one carried value set on every vertex. */
function tagged(thing, name, value) {
    const g = flatten(thing).clone();
    const a = g.attributes[name];
    for (let i = 0; i < a.count; i++)
        for (let k = 0; k < a.itemSize; k++)
            a.array[i * a.itemSize + k] = value[k];
    return g;
}

const evaluator = new Evaluator();
evaluator.attributes = ["position", "normal"];
evaluator.useGroups = false;

function brush(thing) {
    const g = flatten(thing);
    g.computeVertexNormals();
    const b = new Brush(g);
    b.updateMatrixWorld();
    return b;
}

function boolean(op, first, rest) {
    let result = brush(first);
    for (const other of rest) {
        result = evaluator.evaluate(result, brush(other), op);
        result.updateMatrixWorld();
    }
    return flatten(result.geometry);
}

/** The helpers a script gets, on top of THREE itself. */
export const helpers = {
    THREE,
    /** A box [x, y, z] centred on the origin, edges chamfered by `bevel` metres. */
    box: (size, { bevel = 0 } = {}) =>
        geometryOf(triangulate(bevelBox(size, bevel)).positions),
    /** The first shape with the others cut out of it. */
    cut: (a, ...others) => boolean(SUBTRACTION, a, others),
    /** The shapes fused into one closed solid (overlaps removed). */
    fuse: (a, ...others) => boolean(ADDITION, a, others),
    /** Only what all the shapes share. */
    common: (a, ...others) => boolean(INTERSECTION, a, others),
    /** The shapes kept as they are, in one geometry (cheap, overlaps stay). */
    join: (...things) => flatten(things),
    /** Turned by `turn` degrees [x, y, z] (or about y for a number), then moved by `to`. */
    at: (thing, to = [0, 0, 0], turn = 0) => {
        const g = flatten(thing).clone();
        const [rx, ry, rz] = (Array.isArray(turn) ? turn : [0, turn, 0]).map(
            (d) => (d * Math.PI) / 180
        );
        g.applyMatrix4(
            new THREE.Matrix4().makeRotationFromEuler(
                new THREE.Euler(rx, ry, rz)
            )
        );
        g.translate(...to);
        return g;
    },
    /**
     * A flat outline (points [x, y], counter-clockwise) pushed `depth` along z,
     * centred on z = 0, edges bevelled by `bevel`.
     */
    extrude: (outline, depth, { bevel = 0, holes = [] } = {}) => {
        const shape = new THREE.Shape(
            outline.map(([x, y]) => new THREE.Vector2(x, y))
        );
        for (const h of holes)
            shape.holes.push(
                new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))
            );
        const g = new THREE.ExtrudeGeometry(shape, {
            depth: depth - 2 * bevel,
            bevelEnabled: bevel > 0,
            bevelThickness: bevel,
            bevelSize: bevel,
            bevelSegments: 1,
            curveSegments: 12,
        });
        g.translate(0, 0, -(depth - 2 * bevel) / 2);
        return g;
    },
    /**
     * A profile (points [radius, y]) turned about y. Shaded round, and
     * each run of the profile between two sharp corners is textured as
     * one strip wrapped around it; `flat: true` keeps the facets.
     */
    lathe: (profile, sides = 32, { flat = false } = {}) => {
        const g = new THREE.LatheGeometry(
            profile.map(([r, y]) => new THREE.Vector2(r, y)),
            sides
        );
        // v by length along the profile, so texture isn't squeezed onto
        // its short runs.
        const along = [0];
        for (let j = 1; j < profile.length; j++)
            along.push(
                along[j - 1] +
                    Math.hypot(
                        profile[j][0] - profile[j - 1][0],
                        profile[j][1] - profile[j - 1][1]
                    )
            );
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
            const j = Math.round(uv.getY(i) * (profile.length - 1));
            uv.setY(i, along[j] / (along[along.length - 1] || 1));
        }
        return flat ? g : tagged(g, "smooth", [40]);
    },
    /** A cylinder centred on the origin, along y; round unless `flat`. */
    cylinder: (radius, height, sides = 24, { flat = false } = {}) => {
        const g = new THREE.CylinderGeometry(radius, radius, height, sides);
        return flat ? g : tagged(g, "smooth", [40]);
    },
    /**
     * A round tube along a path of points [x, y, z] (a bent arm, a pipe,
     * a cable), smoothed through them.
     */
    tube: (points, radius, { sides = 12, steps = 32 } = {}) =>
        tagged(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(
                    points.map((p) => new THREE.Vector3(...p)),
                    false,
                    "centripetal"
                ),
                steps,
                radius,
                sides
            ),
            "smooth",
            [40]
        ),
    /** A ball (a bulb, a knob), centred on the origin. */
    ball: (radius, sides = 24) =>
        tagged(
            new THREE.SphereGeometry(radius, sides, Math.ceil(sides / 2)),
            "smooth",
            [40]
        ),
    /**
     * Shades `thing` round: faces meeting at less than `crease` degrees
     * share their normals, and a surface that carries its own
     * coordinates is textured as one piece.
     */
    smooth: (thing, crease = 40) => tagged(thing, "smooth", [crease]),
    /**
     * Makes `thing` emit light of `color` [r, g, b] (0 to 1) times
     * `strength`: a bulb, a screen, a strip light. It takes no texture.
     */
    glow: (thing, color = [1, 0.85, 0.6], strength = 1) =>
        tagged(
            thing,
            "glow",
            color.map((c) => Math.max(c, 0.001) * strength)
        ),
};

/**
 * Runs a script file and returns its triangles: positions, and per vertex
 * the surface's own coordinates, crease angle and glow colour.
 */
export async function scriptGeometry(path) {
    const module = await import(pathToFileURL(path).href + `?t=${Date.now()}`);
    const build = module.default;
    if (typeof build !== "function")
        throw new Error(`${path}: export a default function`);
    const g = flatten(await build(helpers));
    // Without the slivers round shapes close with (a pole, an axis).
    const p = g.attributes.position.array;
    const keep = [];
    for (let t = 0; t < p.length / 9; t++) {
        const e = (a, b) =>
            [0, 1, 2].map((k) => p[t * 9 + b * 3 + k] - p[t * 9 + a * 3 + k]);
        const [u, v] = [e(0, 1), e(0, 2)];
        const area = Math.hypot(
            u[1] * v[2] - u[2] * v[1],
            u[2] * v[0] - u[0] * v[2],
            u[0] * v[1] - u[1] * v[0]
        );
        if (area > 1e-9) keep.push(t);
    }
    const take = (name, size) => {
        const from = g.attributes[name].array;
        const out = new Float32Array(keep.length * 3 * size);
        keep.forEach((t, n) =>
            out.set(
                from.subarray(t * 3 * size, (t + 1) * 3 * size),
                n * 3 * size
            )
        );
        return out;
    };
    return {
        positions: take("position", 3),
        sourceUvs: take("uv", 2),
        smooth: take("smooth", 1),
        glow: take("glow", 3),
    };
}
