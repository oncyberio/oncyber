import * as THREE from "three/webgpu";
import {
    Fn,
    If,
    Loop,
    abs,
    atan,
    cos,
    dot,
    exp,
    float as f32,
    fwidth,
    instanceIndex,
    int as i32,
    ivec2,
    max,
    min,
    mix,
    normalView,
    normalize,
    positionGeometry,
    positionView,
    pow,
    saturate,
    sin,
    smoothstep,
    texture,
    uniform,
    varying,
    vec2,
    vec3,
} from "three/tsl";
import type { MannequinBase } from "./base";
import { AURA_STOPS, LOOK, type MannequinLooks } from "./look";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

/**
 * How the mannequin is drawn: one material, no picture. Its look is a row
 * of a small table (look.ts), the row a figure's own: a crowd of them is
 * one mesh drawn many times, each with its own colours.
 *
 * The aura is worked out once a vertex, from where the vertex rests and
 * the row's colours, and handed to its pixels blended: it is soft
 * everywhere, so the triangles between vertices carry it as well as each
 * pixel working it out would. The eyes and the glow at the outline are
 * worked out per pixel: they have edges.
 */

/** Where the light comes from, as the viewer sees it: over their left. */
const KEY = normalize(vec3(-0.42, 0.56, 0.72));

/** One cell of the table: four numbers. */
function cell(table: Node, column: number | Node, row: Node): Node {
    const read = table.load(
        ivec2(typeof column === "number" ? i32(column) : column, row)
    );
    read.updateMatrix = false;
    read.updateType = "none";
    return read;
}

/** A cell read once a vertex and handed to its pixels unblended. */
const once = (node: Node): Node =>
    (varying(node) as Node).setInterpolation("flat", "either");

/**
 * The aura at a resting point: each stop holds it by a bell of how far it
 * is in the stop's reaches, counted from the nearest stop, so that only
 * the nearest stops count far from all of them and the colour never fades
 * to nothing. As `auraAt` in look.ts.
 */
function auraOf(table: Node, row: Node, rest: Node): Node {
    return Fn(() => {
        const count = cell(table, LOOK.misc, row).w.toVar();
        const q = vec3(abs(rest.x), rest.y, rest.z).toVar();
        const far = (i: Node) => {
            const first = i32(LOOK.stops).add(i.mul(2));
            const wide = cell(table, first, row).w;
            const at = cell(table, first.add(1), row);
            const d = q.sub(at.xyz);
            return d.x
                .mul(d.x)
                .add(d.z.mul(d.z))
                .div(wide.mul(wide))
                .add(d.y.mul(d.y).div(at.w.mul(at.w)));
        };
        const nearest = f32(1e9).toVar();
        Loop(AURA_STOPS, ({ i }: { i: Node }) => {
            If(f32(i).lessThan(count), () => {
                nearest.assign(min(nearest, far(i)));
            });
        });
        const sum = vec3(0).toVar();
        const total = f32(0).toVar();
        Loop(AURA_STOPS, ({ i }: { i: Node }) => {
            If(f32(i).lessThan(count), () => {
                const hold = exp(nearest.sub(far(i)));
                const first = i32(LOOK.stops).add(i.mul(2));
                sum.addAssign(cell(table, first, row).xyz.mul(hold));
                total.addAssign(hold);
            });
        });
        return sum.div(max(total, 1e-6));
    })();
}

/** The mannequin's material, reading its looks from `looks`. */
export function createMannequinMaterial(
    base: MannequinBase,
    looks: MannequinLooks
) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = "mannequin";
    const table = texture(looks.texture);
    // A crowd's figure reads its own row; a figure alone reads the first.
    const row = i32(instanceIndex);
    const rest = positionGeometry;
    const aura = varying(auraOf(table, row, rest)) as Node;
    const edge = once(cell(table, LOOK.edge, row));
    const eyeColour = once(cell(table, LOOK.eyeColour, row));
    const eye = once(cell(table, LOOK.eye, row));
    const misc = once(cell(table, LOOK.misc, row));
    const headCentre = uniform(new THREE.Vector3(...base.head.centre));
    const headRadius = uniform(base.head.radius);

    material.colorNode = Fn(() => {
        // The eyes, on the face wrapped round the head: how far round
        // from the middle of the face, and how high, in metres. Asked
        // for first: rates of change are only to be had where every
        // pixel takes the same path.
        const q = rest.sub(headCentre);
        const round = atan(q.x, q.z).mul(headRadius);
        const e = vec2(abs(round).sub(eye.x), rest.y.sub(eye.y));
        // Turned so its outer corner is up by the tilt.
        const t = misc.x;
        const local = vec2(
            e.x.mul(cos(t)).add(e.y.mul(sin(t))),
            e.y.mul(cos(t)).sub(e.x.mul(sin(t)))
        );
        // An almond: two arcs meeting at a point at each corner. Inside
        // where this is under one.
        const along = local.x.div(eye.z);
        const almond = abs(local.y).div(eye.w).add(along.mul(along)).toVar();
        const soft = max(fwidth(almond), 1e-4).toVar();
        const inside = smoothstep(f32(1).add(soft), f32(1).sub(soft), almond);
        // Its glow, falling away with how far out from its edge.
        const glow = exp(
            max(almond.sub(1), 0).mul(eye.w).div(misc.y).negate()
        ).mul(eyeColour.w);

        // The aura, hardly shaped by the light.
        const n = normalize(normalView);
        const toViewer = normalize(positionView.negate());
        const lit = saturate(dot(n, KEY).mul(0.5).add(0.5));
        const form = mix(f32(0.8), f32(1.05), lit);
        const skin = aura.mul(mix(form, f32(1), misc.z)).toVar();
        // Turning away from the viewer it fades to the edge's colour.
        const rim = pow(f32(1).sub(saturate(dot(n, toViewer))), 3);
        skin.assign(mix(skin, edge.xyz, rim.mul(edge.w)));
        return mix(skin, eyeColour.xyz, saturate(max(inside, glow)));
    })();
    return material;
}
