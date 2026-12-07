/**
 * A whole person: a scan-derived head grafted onto a scan-derived body
 * as one mesh. Head and body each take their own identity numbers; the
 * head then follows where the body puts its head, and the neck's skin
 * is drawn onto the body's so the join does not show.
 */
import { weldByPlace } from "./mesh";
import type { MeshData } from "./mesh";

export interface PersonData extends MeshData {
    /** Source vertices below this are the head's, the rest the body's. */
    nHead: number;
    headIdentity: Float32Array;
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
}

export async function loadPerson(base: string): Promise<PersonData> {
    const get = async (name: string) =>
        (await fetch(`${base}/${name}`)).arrayBuffer();
    const meta = await (await fetch(`${base}/meta.json`)).json();
    const [
        neutral,
        src,
        uv,
        index,
        head,
        body,
        regions,
        band,
        weights,
        anchors,
    ] = await Promise.all(
        [
            "neutral.bin",
            "src.bin",
            "uv.bin",
            "index.bin",
            "head_identity.bin",
            "body_identity.bin",
            "regions.bin",
            "band.bin",
            "band_weights.bin",
            "anchors.bin",
        ].map(get)
    );
    const data: PersonData = {
        meta: {
            nSrc: meta.nSrc,
            nRender: meta.nRender,
            groups: meta.groups,
        },
        neutral: new Float32Array(neutral),
        src: new Uint32Array(src),
        uv: new Float32Array(uv),
        index: new Uint32Array(index),
        weld: weldByPlace(new Float32Array(neutral)),
        nHead: meta.nHead,
        headIdentity: new Float32Array(head),
        bodyIdentity: new Float32Array(body),
        headModes: meta.identities.head,
        bodyModes: meta.identities.body,
        band: new Uint32Array(band),
        bandWeights: new Float32Array(weights),
        anchors: new Uint32Array(anchors),
        regions: { names: meta.regions, values: new Float32Array(regions) },
        eyes: meta.eyes,
    };
    return data;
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
    body: ArrayLike<number>
): Float32Array {
    const out = new Float32Array(data.neutral);
    const nHead3 = data.nHead * 3;
    const nBody3 = (data.meta.nSrc - data.nHead) * 3;
    for (let k = 0; k < head.length && k < data.headModes; k++) {
        const w = head[k];
        if (!w) continue;
        const at = k * nHead3;
        for (let i = 0; i < nHead3; i++)
            out[i] += w * data.headIdentity[at + i];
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
