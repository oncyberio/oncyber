/**
 * A whole person: a scan-derived head grafted onto a scan-derived body
 * as one mesh. Head and body each take their own identity numbers; the
 * head then follows where the body puts its head, and the neck's skin
 * is drawn onto the body's so the join does not show.
 */
import { weldByPlace } from "./mesh";
import type { MeshData } from "./mesh";

export interface Joint {
    name: string;
    /** Index of the parent joint, or -1. */
    parent: number;
    /** Where the joint rests (centimetres). */
    at: [number, number, number];
    /** The VRM humanoid bone this joint is, if it is one. */
    humanoid?: string;
}

export interface PersonData extends MeshData {
    /** Source vertices below this are the head's, the rest the body's. */
    nHead: number;
    /** The head's shape modes in 16-bit steps; a step's size per mode. */
    headIdentity: Int16Array;
    headIdentityScale: Float32Array;
    bodyIdentity: Float32Array;
    headModes: number;
    bodyModes: number;
    /** Four a row: a head vertex and the body triangle it rides on. */
    band: Uint32Array;
    /** Four a row: the triangle's corner weights and how far it rides. */
    bandWeights: Float32Array;
    /** Body vertices that say where the head sits and how large it is. */
    anchors: Uint32Array;
    regions: { names: string[]; values: Float32Array };
    eyes: { left: [number, number]; right: [number, number] };
    /** The skeleton, parents before children, resting in a T-pose. */
    joints: Joint[];
    /** Four joints a source vertex, and how much each carries it. */
    skinJoints: Uint8Array;
    skinWeights: Float32Array;
    /** Named expressions: how far each moves every head vertex. */
    expressions: { names: string[]; moves: Float32Array };
    /** A small network that makes up heads of a given kind. */
    identityDecoder: {
        latent: number;
        genders: string[];
        ancestries: string[];
        layers: [number, number][];
        weights: Float32Array;
    };
    /** Where hair may be drawn in the picture: x, y, width, height. */
    hairTile: [number, number, number, number];
}

/**
 * The strip of triangles that joins head to body has corners in both
 * parts' layouts, so in the picture it would reach from one to the
 * other. Each such triangle gets corners of its own and a small cell
 * of its own in a free part of the picture (x, y, width, height).
 */
function ownTexels(
    mesh: {
        src: Uint32Array;
        uv: Float32Array;
        index: Uint32Array;
    },
    nHead: number,
    tile: [number, number, number, number]
) {
    const strip: number[] = [];
    for (let t = 0; t < mesh.index.length; t += 3) {
        const heads =
            +(mesh.src[mesh.index[t]] < nHead) +
            +(mesh.src[mesh.index[t + 1]] < nHead) +
            +(mesh.src[mesh.index[t + 2]] < nHead);
        if (heads === 1 || heads === 2) strip.push(t);
    }
    if (!strip.length) return mesh;
    const was = mesh.src.length;
    const src = new Uint32Array(was + strip.length * 3);
    const uv = new Float32Array(src.length * 2);
    const index = new Uint32Array(mesh.index);
    src.set(mesh.src);
    uv.set(mesh.uv);
    const across = Math.ceil(Math.sqrt(strip.length));
    const w = tile[2] / across;
    const h = tile[3] / Math.ceil(strip.length / across);
    strip.forEach((t, i) => {
        const x = tile[0] + (i % across) * w;
        const y = tile[1] + Math.floor(i / across) * h;
        const corners = [
            [x + w * 0.1, y + h * 0.1],
            [x + w * 0.9, y + h * 0.1],
            [x + w * 0.1, y + h * 0.9],
        ];
        corners.forEach((corner, k) => {
            const r = was + i * 3 + k;
            src[r] = mesh.src[mesh.index[t + k]];
            uv.set(corner, r * 2);
            index[t + k] = r;
        });
    });
    return { src, uv, index };
}

const FILES = [
    "neutral.bin",
    "src.bin",
    "uv.bin",
    "index.bin",
    "head_identity.bin",
    "head_identity_scale.bin",
    "body_identity.bin",
    "regions.bin",
    "band.bin",
    "band_weights.bin",
    "anchors.bin",
    "skin_joints.bin",
    "skin_weights.bin",
    "expressions.bin",
    "identity_decoder.bin",
];

/**
 * Reads a built person. `read` fetches one file of the data folder by
 * name; given a string instead, the files are fetched under that address.
 */
export async function loadPerson(
    read: string | ((name: string) => Promise<ArrayBuffer>)
): Promise<PersonData> {
    const get =
        typeof read === "string"
            ? async (name: string) =>
                  (await fetch(`${read}/${name}`)).arrayBuffer()
            : read;
    const meta = JSON.parse(new TextDecoder().decode(await get("meta.json")));
    const [
        neutral,
        src,
        uv,
        index,
        head,
        headScale,
        body,
        regions,
        band,
        weights,
        anchors,
        skinJoints,
        skinWeights,
        expressions,
        decoder,
    ] = await Promise.all(FILES.map(get));
    const mesh = ownTexels(
        {
            src: new Uint32Array(src),
            uv: new Float32Array(uv),
            index: new Uint32Array(index),
        },
        meta.nHead,
        meta.stripTile ?? [0.01, 0.01, 0.23, 0.19]
    );
    return {
        meta: {
            nSrc: meta.nSrc,
            nRender: mesh.src.length,
            groups: meta.groups,
        },
        neutral: new Float32Array(neutral),
        ...mesh,
        weld: weldByPlace(new Float32Array(neutral)),
        nHead: meta.nHead,
        headIdentity: new Int16Array(head),
        headIdentityScale: new Float32Array(headScale),
        bodyIdentity: new Float32Array(body),
        headModes: meta.identities.head,
        bodyModes: meta.identities.body,
        band: new Uint32Array(band),
        bandWeights: new Float32Array(weights),
        anchors: new Uint32Array(anchors),
        regions: { names: meta.regions, values: new Float32Array(regions) },
        eyes: meta.eyes,
        joints: meta.joints,
        skinJoints: new Uint8Array(skinJoints),
        skinWeights: new Float32Array(skinWeights),
        expressions: {
            names: meta.expressions,
            moves: new Float32Array(expressions),
        },
        identityDecoder: {
            ...meta.identityDecoder,
            weights: new Float32Array(decoder),
        },
        hairTile: meta.hairTile,
    };
}

/**
 * The scale, turn and shift that carry one set of points onto another
 * (Horn's closed form; the turn is the largest eigenvector of a 4x4
 * matrix, found by repeated multiplication).
 */
export function fitSimilarity(
    from: Float32Array,
    to: Float32Array,
    indices: ArrayLike<number>
) {
    const n = indices.length;
    const a = [0, 0, 0];
    const b = [0, 0, 0];
    for (let k = 0; k < n; k++) {
        const i = indices[k] * 3;
        for (let c = 0; c < 3; c++) {
            a[c] += from[i + c] / n;
            b[c] += to[i + c] / n;
        }
    }
    const s = new Float64Array(9);
    let la = 0;
    let lb = 0;
    for (let k = 0; k < n; k++) {
        const i = indices[k] * 3;
        const x = [from[i] - a[0], from[i + 1] - a[1], from[i + 2] - a[2]];
        const y = [to[i] - b[0], to[i + 1] - b[1], to[i + 2] - b[2]];
        for (let r = 0; r < 3; r++)
            for (let c = 0; c < 3; c++) s[r * 3 + c] += x[r] * y[c];
        la += x[0] * x[0] + x[1] * x[1] + x[2] * x[2];
        lb += y[0] * y[0] + y[1] * y[1] + y[2] * y[2];
    }
    const [sxx, sxy, sxz, syx, syy, syz, szx, szy, szz] = s;
    const m = [
        [sxx + syy + szz, syz - szy, szx - sxz, sxy - syx],
        [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz],
        [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy],
        [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz],
    ];
    // Shift so the wanted eigenvalue is the largest in size.
    let bound = 0;
    for (const row of m)
        bound = Math.max(
            bound,
            row.reduce((t, v) => t + Math.abs(v), 0)
        );
    let q = [1, 0, 0, 0];
    for (let it = 0; it < 200; it++) {
        const next = [0, 0, 0, 0];
        for (let r = 0; r < 4; r++) {
            next[r] = bound * q[r];
            for (let c = 0; c < 4; c++) next[r] += m[r][c] * q[c];
        }
        const l = Math.hypot(...next) || 1;
        q = next.map((v) => v / l);
    }
    const [w, x, y, z] = q;
    const turn = [
        1 - 2 * (y * y + z * z),
        2 * (x * y - w * z),
        2 * (x * z + w * y),
        2 * (x * y + w * z),
        1 - 2 * (x * x + z * z),
        2 * (y * z - w * x),
        2 * (x * z - w * y),
        2 * (y * z + w * x),
        1 - 2 * (x * x + y * y),
    ];
    return { scale: la > 0 ? Math.sqrt(lb / la) : 1, turn, from: a, to: b };
}

export function shapePerson(
    data: PersonData,
    head: ArrayLike<number>,
    body: ArrayLike<number>,
    expression: Record<string, number> = {}
): Float32Array {
    const out = new Float32Array(data.neutral);
    const nHead3 = data.nHead * 3;
    const nBody3 = (data.meta.nSrc - data.nHead) * 3;
    for (let k = 0; k < head.length && k < data.headModes; k++) {
        const w = head[k] * data.headIdentityScale[k];
        if (!w) continue;
        const at = k * nHead3;
        for (let i = 0; i < nHead3; i++)
            out[i] += w * data.headIdentity[at + i];
    }
    for (const [name, w] of Object.entries(expression)) {
        const k = data.expressions.names.indexOf(name);
        if (k < 0 || !w) continue;
        const at = k * nHead3;
        for (let i = 0; i < nHead3; i++)
            out[i] += w * data.expressions.moves[at + i];
    }
    let moved = false;
    for (let k = 0; k < body.length && k < data.bodyModes; k++) {
        const w = body[k];
        if (!w) continue;
        moved = true;
        const at = k * nBody3;
        for (let i = 0; i < nBody3; i++)
            out[nHead3 + i] += w * data.bodyIdentity[at + i];
    }
    // The head goes where this body carries its head, at its size.
    if (moved) {
        const f = fitSimilarity(data.neutral, out, data.anchors);
        const t = f.turn;
        for (let i = 0; i < nHead3; i += 3) {
            const x = out[i] - f.from[0];
            const y = out[i + 1] - f.from[1];
            const z = out[i + 2] - f.from[2];
            out[i] = f.scale * (t[0] * x + t[1] * y + t[2] * z) + f.to[0];
            out[i + 1] = f.scale * (t[3] * x + t[4] * y + t[5] * z) + f.to[1];
            out[i + 2] = f.scale * (t[6] * x + t[7] * y + t[8] * z) + f.to[2];
        }
    }
    // The neck's skin rides on the body's, wholly so at the cut.
    for (let k = 0; k < data.band.length / 4; k++) {
        const v = data.band[k * 4] * 3;
        const weight = data.bandWeights[k * 4 + 3];
        for (let c = 0; c < 3; c++) {
            let q = 0;
            for (let j = 0; j < 3; j++)
                q +=
                    data.bandWeights[k * 4 + j] *
                    out[data.band[k * 4 + 1 + j] * 3 + c];
            out[v + c] += (q - out[v + c]) * weight;
        }
    }
    return out;
}

/**
 * Shape weights for a made-up person: the same seed always gives the
 * same weights. `spread` is how far from average they may fall; about
 * 1 for heads and 0.7 for bodies stays within people one might meet.
 */
export function randomWeights(
    seed: number,
    count: number,
    spread = 1
): number[] {
    let s = seed >>> 0 || 1;
    const next = () => {
        s ^= s << 13;
        s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5;
        s >>>= 0;
        return (s + 0.5) / 4294967296;
    };
    return Array.from(
        { length: count },
        () =>
            Math.sqrt(-2 * Math.log(next())) *
            Math.cos(2 * Math.PI * next()) *
            spread
    );
}

export interface HeadKind {
    gender: "female" | "male";
    ancestry: "middleEastern" | "asian" | "white" | "black";
    /** The same seed always gives the same head. */
    seed: number;
    /** How far from the kind's average: 0 the average, 1 as people vary. */
    spread?: number;
    /** -1 lean, 0 as most people, 1 heavy. */
    weight?: number;
}

/**
 * Head weights for a made-up person of a given kind, from the small
 * network that came with the head's scans. Two labels and a list of
 * random numbers go in; one weight for each head mode comes out.
 */
export function sampleHead(data: PersonData, kind: HeadKind): Float32Array {
    const d = data.identityDecoder;
    const latent = randomWeights(kind.seed, d.latent, kind.spread ?? 1);
    let x = new Float32Array(d.layers[0][0]);
    x.set(latent);
    x[d.latent + d.genders.indexOf(kind.gender)] = 1;
    x[d.latent + d.genders.length + d.ancestries.indexOf(kind.ancestry)] = 1;
    let at = 0;
    d.layers.forEach(([from, to], layer) => {
        const next = new Float32Array(to);
        const bias = at + from * to;
        for (let j = 0; j < to; j++) {
            let sum = d.weights[bias + j];
            for (let i = 0; i < from; i++)
                sum += x[i] * d.weights[at + i * to + j];
            // Every layer but the last passes only what is above zero.
            next[j] = layer < d.layers.length - 1 ? Math.max(sum, 0) : sum;
        }
        at = bias + to;
        x = next;
    });
    // The scans' average face is a heavy one: the first mode slims it.
    x[0] += 2.4 - 2 * (kind.weight ?? 0);
    // A little of every early mode on top: the network's heads are
    // closer to their kind's average than people are.
    const own = randomWeights(kind.seed + 7919, 80, 0.45 * (kind.spread ?? 1));
    for (let k = 1; k < own.length && k < x.length; k++) x[k] += own[k];
    return x;
}

export interface BodyKind {
    gender: "female" | "male";
    /** -1 lean, 0 as most people, 1 heavy. */
    weight?: number;
    /** 0 soft, 1 muscular. */
    muscle?: number;
    seed?: number;
}

/**
 * Body weights for a made-up person. The first three modes are weight,
 * sex and muscle (read off pictures of each); the rest vary a little.
 */
export function sampleBody(kind: BodyKind): Float32Array {
    const out = new Float32Array(20);
    if (kind.seed) out.set(randomWeights(kind.seed, 20, 0.45));
    out[0] = -1.7 + 1.5 * (kind.weight ?? 0) + out[0] * 0.3;
    out[1] = (kind.gender === "male" ? -2 : 2) + out[1] * 0.3;
    out[2] = 0.6 - 2.4 * (kind.muscle ?? 0.4) + out[2] * 0.3;
    return out;
}

const jointRings = new WeakMap<PersonData, Uint32Array[]>();

/** For each joint, the vertices whose middle says where the joint is. */
function ringsOf(data: PersonData): Uint32Array[] {
    const cached = jointRings.get(data);
    if (cached) return cached;
    const count = data.meta.nSrc;
    const lists: number[][] = data.joints.map(() => []);
    // The skin a joint shares with its parent rings the joint.
    for (let v = 0; v < count; v++) {
        for (let a = 0; a < 4; a++) {
            const j = data.skinJoints[v * 4 + a];
            if (data.skinWeights[v * 4 + a] < 0.2) continue;
            const parent = data.joints[j].parent;
            if (parent < 0) continue;
            for (let b = 0; b < 4; b++)
                if (
                    data.skinJoints[v * 4 + b] === parent &&
                    data.skinWeights[v * 4 + b] >= 0.2
                )
                    lists[j].push(v);
        }
    }
    const rings = lists.map((list, j) => {
        if (list.length >= 8) return new Uint32Array(list);
        // Otherwise the nearest skin the joint or its parent carries.
        const at = data.joints[j].at;
        const parent = data.joints[j].parent;
        const near: [number, number][] = [];
        for (let v = 0; v < count; v++) {
            let carried = false;
            for (let a = 0; a < 4; a++) {
                const k = data.skinJoints[v * 4 + a];
                if (
                    (k === j || k === parent) &&
                    data.skinWeights[v * 4 + a] > 0.2
                )
                    carried = true;
            }
            if (!carried) continue;
            near.push([
                Math.hypot(
                    data.neutral[v * 3] - at[0],
                    data.neutral[v * 3 + 1] - at[1],
                    data.neutral[v * 3 + 2] - at[2]
                ),
                v,
            ]);
        }
        near.sort((a, b) => a[0] - b[0]);
        return new Uint32Array(near.slice(0, 40).map((n) => n[1]));
    });
    jointRings.set(data, rings);
    return rings;
}

/**
 * Where the skeleton's joints are in a shaped person, three a joint.
 * Each joint keeps its place among the skin round it: it moves with
 * that skin's middle and as far from it as the skin has grown.
 */
export function placeJoints(data: PersonData, p: Float32Array): Float32Array {
    const rings = ringsOf(data);
    const out = new Float32Array(data.joints.length * 3);
    data.joints.forEach((joint, j) => {
        const ring = rings[j];
        if (!ring.length) {
            out.set(joint.at, j * 3);
            return;
        }
        const was = [0, 0, 0];
        const now = [0, 0, 0];
        for (const v of ring)
            for (let c = 0; c < 3; c++) {
                was[c] += data.neutral[v * 3 + c] / ring.length;
                now[c] += p[v * 3 + c] / ring.length;
            }
        let spreadWas = 0;
        let spreadNow = 0;
        for (const v of ring)
            for (let c = 0; c < 3; c++) {
                spreadWas += (data.neutral[v * 3 + c] - was[c]) ** 2;
                spreadNow += (p[v * 3 + c] - now[c]) ** 2;
            }
        const grown = spreadWas > 0 ? Math.sqrt(spreadNow / spreadWas) : 1;
        for (let c = 0; c < 3; c++)
            out[j * 3 + c] = now[c] + (joint.at[c] - was[c]) * grown;
    });
    return out;
}
