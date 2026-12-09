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
// applied; the kit then gives it hotspot UVs and flat normals, so the
// script only writes shape.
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

/** Anything a script returns, as one non-indexed geometry with transforms applied. */
export function flatten(thing) {
    const parts = [];
    const add = (geometry, matrix) => {
        let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        for (const name of Object.keys(g.attributes))
            if (name !== "position") g.deleteAttribute(name);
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
            "a script returns a BufferGeometry, a Mesh, a Group or a list of them",
        );
    };
    visit(thing);
    if (!parts.length) throw new Error("the script built nothing");
    return parts.length === 1 ? parts[0] : mergeGeometries(parts);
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
            (d) => (d * Math.PI) / 180,
        );
        g.applyMatrix4(
            new THREE.Matrix4().makeRotationFromEuler(
                new THREE.Euler(rx, ry, rz),
            ),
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
            outline.map(([x, y]) => new THREE.Vector2(x, y)),
        );
        for (const h of holes)
            shape.holes.push(
                new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))),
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
    /** A profile (points [radius, y]) turned about y in `sides` flat facets. */
    lathe: (profile, sides = 16) =>
        new THREE.LatheGeometry(
            profile.map(([r, y]) => new THREE.Vector2(r, y)),
            sides,
        ),
    /** A cylinder of `sides` flat facets, centred on the origin, along y. */
    cylinder: (radius, height, sides = 16) =>
        new THREE.CylinderGeometry(radius, radius, height, sides),
};

/** Runs a script file and returns its triangles as { positions }. */
export async function scriptGeometry(path) {
    const module = await import(pathToFileURL(path).href + `?t=${Date.now()}`);
    const build = module.default;
    if (typeof build !== "function")
        throw new Error(`${path}: export a default function`);
    const g = flatten(await build(helpers));
    return { positions: Float32Array.from(g.attributes.position.array) };
}
