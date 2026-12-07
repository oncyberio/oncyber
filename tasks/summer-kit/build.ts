/**
 * Maps Summer's picture for the avatar maker (frontend/features/
 * procedural-avatar/summer/kit.ts says what the map holds), and finds what
 * the maker needs to know of Summer's model: which piece each triangle is,
 * where the head and the shades are.
 *
 *   cd tasks/summer-kit && npm ci && npm run build
 *   npm run build -- --preview out
 *
 * Writes `frontend/public/models/summer-kit.png` and `summer-kit.json`
 * from `frontend/public/models/summer_unlit_fixed_scaled.vrm`. With
 * `--preview`, also writes Summer's picture painted again from the map in
 * Summer's own colours and in others, and says how far the first is from
 * Summer's.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { PNG } from "pngjs";
import {
    SLOT,
    SUMMER_SLOT_COLOURS,
    paintSummer,
    shade,
    shadeByte,
    type Rgb,
    type SummerKitData,
} from "../../frontend/features/procedural-avatar/summer/kit.ts";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const MODELS = path.join(HERE, "../../frontend/public/models");
const SOURCE = path.join(MODELS, "summer_unlit_fixed_scaled.vrm");

const { values } = parseArgs({ options: { preview: { type: "string" } } });

// --- The model -------------------------------------------------------------

const file = readFileSync(SOURCE);
const jsonLength = file.readUInt32LE(12);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const gltf: any = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
const binStart = 20 + jsonLength + 8;
const bin = file.subarray(
    binStart,
    binStart + file.readUInt32LE(20 + jsonLength)
);
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READ: Record<number, [number, (view: DataView, at: number) => number]> = {
    5121: [1, (v, at) => v.getUint8(at)],
    5123: [2, (v, at) => v.getUint16(at, true)],
    5125: [4, (v, at) => v.getUint32(at, true)],
    5126: [4, (v, at) => v.getFloat32(at, true)],
};
function accessor(index: number) {
    const a = gltf.accessors[index];
    const view = gltf.bufferViews[a.bufferView];
    const width = WIDTH[a.type];
    const [bytes, read] = READ[a.componentType];
    const stride = view.byteStride || bytes * width;
    const base = (view.byteOffset || 0) + (a.byteOffset || 0);
    const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const out = new Float64Array(a.count * width);
    for (let i = 0; i < a.count; i++)
        for (let c = 0; c < width; c++)
            out[i * width + c] = read(data, base + i * stride + c * bytes);
    return out;
}
if (gltf.meshes.length !== 1 || gltf.meshes[0].primitives.length !== 1)
    throw new Error("Summer was one mesh: the model has changed");
const primitive = gltf.meshes[0].primitives[0];
const position = accessor(primitive.attributes.POSITION);
const uv = accessor(primitive.attributes.TEXCOORD_0);
const joints = accessor(primitive.attributes.JOINTS_0);
const weights = accessor(primitive.attributes.WEIGHTS_0);
const index = accessor(primitive.indices);
const vertexCount = position.length / 3;
const triangleCount = index.length / 3;
const jointNames: string[] = gltf.skins[0].joints.map((node: number) =>
    String(gltf.nodes[node].name).replace(/^mixamorig:?/, "")
);

const image =
    gltf.images[
        gltf.textures[
            primitive.material !== undefined
                ? gltf.materials[primitive.material].pbrMetallicRoughness
                      .baseColorTexture.index
                : 0
        ].source
    ];
const imageView = gltf.bufferViews[image.bufferView];
const picture = PNG.sync.read(
    bin.subarray(
        imageView.byteOffset || 0,
        (imageView.byteOffset || 0) + imageView.byteLength
    )
);
const SIZE = picture.width;
if (picture.height !== SIZE) throw new Error("Summer's picture was square");
const original = new Uint8Array(picture.data);
const pixel = (x: number, y: number): Rgb => {
    const at = (y * SIZE + x) * 4;
    return [original[at], original[at + 1], original[at + 2]];
};
const texel = (u: number, v: number): Rgb =>
    pixel(
        Math.min(SIZE - 1, Math.max(0, Math.floor(u * SIZE))),
        Math.min(SIZE - 1, Math.max(0, Math.floor(v * SIZE)))
    );
const lightness = ([r, g, b]: Rgb) =>
    (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// --- Pieces: what each triangle is -----------------------------------------

// Pieces are joined only where they share a point (UV seams split them).
const welded = new Map<string, number>();
const weld = new Int32Array(vertexCount);
for (let v = 0; v < vertexCount; v++) {
    const key = [0, 1, 2].map((c) => position[v * 3 + c].toFixed(4)).join();
    if (!welded.has(key)) welded.set(key, welded.size);
    weld[v] = welded.get(key);
}
const parent = Int32Array.from({ length: welded.size }, (_, i) => i);
const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
};
for (let t = 0; t < triangleCount; t++) {
    const a = find(weld[index[t * 3]]);
    for (let k = 1; k < 3; k++) parent[find(weld[index[t * 3 + k]])] = a;
}
const dominant = (v: number) => {
    let best = 0;
    for (let k = 1; k < 4; k++)
        if (weights[v * 4 + k] > weights[v * 4 + best]) best = k;
    return jointNames[joints[v * 4 + best]];
};
const groups = new Map<number, number[]>();
for (let t = 0; t < triangleCount; t++) {
    const root = find(weld[index[t * 3]]);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(t);
}
const pieces = new Array<string>(triangleCount);
const headGroups: number[][] = [];
for (const triangles of groups.values()) {
    const vertices = new Set(
        triangles.flatMap((t) => [0, 1, 2].map((k) => index[t * 3 + k]))
    );
    const named = [...vertices].map(dominant);
    const share = (test: RegExp) =>
        named.filter((name) => test.test(name)).length / named.length;
    const light =
        triangles.reduce((sum, t) => {
            const u =
                (uv[index[t * 3] * 2] +
                    uv[index[t * 3 + 1] * 2] +
                    uv[index[t * 3 + 2] * 2]) /
                3;
            const v =
                (uv[index[t * 3] * 2 + 1] +
                    uv[index[t * 3 + 1] * 2 + 1] +
                    uv[index[t * 3 + 2] * 2 + 1]) /
                3;
            return sum + lightness(texel(u, v));
        }, 0) / triangles.length;
    let piece: string;
    if (share(/^Head|^Neck/) > 0.5) {
        if (light < 0.15) piece = "s";
        else {
            headGroups.push(triangles);
            continue;
        }
    } else if (share(/Foot|Toe/) > 0.5 && light < 0.25) piece = "f";
    else if (share(/Leg|Foot|Toe/) > 0.5) piece = "l";
    else if (share(/Hand|Arm/) > 0.5 && share(/Shoulder|Spine/) < 0.3)
        piece = "a";
    else piece = "t";
    for (const t of triangles) pieces[t] = piece;
}
// The head is the largest piece on the head bone; the rays are the rest.
headGroups.sort((a, b) => b.length - a.length);
headGroups.forEach((triangles, i) => {
    for (const t of triangles) pieces[t] = i === 0 ? "h" : "r";
});
const counts: Record<string, number> = {};
for (const piece of pieces) counts[piece] = (counts[piece] || 0) + 1;
console.log("triangles by piece", counts);
for (const piece of "tahrslf")
    if (!counts[piece])
        throw new Error(`No ${piece} piece: the model has changed`);

// --- Where each piece is in the picture ------------------------------------

/** Which piece each pixel shows (0 for none), and how much hand it is. */
const pieceAt = new Uint8Array(SIZE * SIZE);
const handAt = new Float32Array(SIZE * SIZE);
const handOf = (v: number) => {
    let sum = 0;
    for (let k = 0; k < 4; k++)
        if (/Hand/.test(jointNames[joints[v * 4 + k]]))
            sum += weights[v * 4 + k];
    return sum;
};
const area3 = (t: number) => {
    const p = [0, 1, 2].map((k) => index[t * 3 + k] * 3);
    const e1 = [0, 1, 2].map((c) => position[p[1] + c] - position[p[0] + c]);
    const e2 = [0, 1, 2].map((c) => position[p[2] + c] - position[p[0] + c]);
    return (
        Math.hypot(
            e1[1] * e2[2] - e1[2] * e2[1],
            e1[2] * e2[0] - e1[0] * e2[2],
            e1[0] * e2[1] - e1[1] * e2[0]
        ) / 2
    );
};
const areaUv = (t: number) => {
    const [a, b, c] = [0, 1, 2].map((k) => index[t * 3 + k] * 2);
    return (
        Math.abs(
            (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) -
                (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1])
        ) / 2
    );
};
/** Call `each` for every pixel whose middle is in a triangle. */
function raster(t: number, each: (at: number, weights: number[]) => void) {
    const p = [0, 1, 2].map((k) => [
        uv[index[t * 3 + k] * 2] * SIZE,
        uv[index[t * 3 + k] * 2 + 1] * SIZE,
    ]);
    const [[ax, ay], [bx, by], [cx, cy]] = p;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(SIZE - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(SIZE - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den;
            const l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den;
            const l3 = 1 - l1 - l2;
            if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6)
                each(y * SIZE + x, [l1, l2, l3]);
        }
}
// Slivers (a triangle with next to no room in the picture, stretched over
// the body) first, so where they cross a piece's own pixels, it wins.
const density = (t: number) => areaUv(t) / Math.max(area3(t), 1e-12);
const medianDensity: Record<string, number> = {};
for (const piece of "tahrsl") {
    const all = pieces
        .flatMap((p, t) => (p === piece ? [density(t)] : []))
        .sort((a, b) => a - b);
    medianDensity[piece] = all[all.length >> 1];
}
const order = pieces
    .map((piece, t) => ({ piece, t }))
    .filter(({ piece }) => piece !== "f")
    .sort((a, b) => {
        const sliver = (x: { piece: string; t: number }) =>
            density(x.t) < medianDensity[x.piece] * 0.25 ? 0 : 1;
        return sliver(a) - sliver(b);
    });
const PIECE_CODE: Record<string, number> = {
    t: 1,
    a: 2,
    h: 3,
    r: 4,
    s: 5,
    l: 6,
};
for (const { piece, t } of order) {
    const hands = [0, 1, 2].map((k) => handOf(index[t * 3 + k]));
    raster(t, (at, w) => {
        pieceAt[at] = PIECE_CODE[piece];
        handAt[at] = w[0] * hands[0] + w[1] * hands[1] + w[2] * hands[2];
    });
}

// --- What each pixel is made of --------------------------------------------

type Ref = { slot: number; colour: Rgb };
const ref = (slot: number): Ref => ({
    slot,
    colour: SUMMER_SLOT_COLOURS[slot],
});
const REFS: Record<number, (at: number) => Ref[]> = {
    1: () => [ref(SLOT.TEE), ref(SLOT.LINES), ref(SLOT.BOTTOMS)],
    2: (at) => [ref(handAt[at] > 0.5 ? SLOT.SKIN : SLOT.ARM)],
    3: () => [ref(SLOT.SKIN)],
    4: () => [ref(SLOT.SKIN)],
    5: () => [ref(SLOT.LENS), ref(SLOT.PAINTED_MARK)],
    6: () => [ref(SLOT.LEG), ref(SLOT.SOCKS), ref(SLOT.STRIPES)],
};
/** How much a fit is held back for shading away from the colour, and for mixing. */
const SHADED = 20;
const MIXED = 60;
const MIXES = [0, 1 / 8, 2 / 8, 3 / 8, 4 / 8, 5 / 8, 6 / 8, 7 / 8];

/**
 * The shading that best makes `colour` of `mix`, and how far off it is.
 * Darker is a share of the colour, lighter a share of the way to white
 * (see `shade`); both are measured against at least a set amount, so a
 * near-white's highlight or a near-black's shadow does not become a large
 * change on a colour with more room.
 */
const ROOM_DOWN = 96;
const ROOM_UP = 128;
function shadeTo(colour: Rgb, mix: number[]) {
    const lum = (c: ArrayLike<number>) =>
        0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const from = lum(mix);
    const change = lum(colour) - from;
    const by =
        change < 0
            ? 1 + Math.max(-1, change / Math.max(from, ROOM_DOWN))
            : 1 + Math.min(1, change / Math.max(255 - from, ROOM_UP));
    const off = Math.hypot(
        ...[0, 1, 2].map((c) => colour[c] - shade(mix[c], by))
    );
    return { by, off };
}

const map = new Uint8Array(SIZE * SIZE * 4);
const write = (at: number, a: number, b: number, t: number, by: number) => {
    map[at * 4] = a | (b << 4);
    map[at * 4 + 1] = Math.round(t * 255);
    map[at * 4 + 2] = shadeByte(by);
    map[at * 4 + 3] = 255;
};
for (let at = 0; at < SIZE * SIZE; at++) {
    const piece = pieceAt[at];
    if (!piece) continue;
    const refs = REFS[piece](at);
    const colour: Rgb = [
        original[at * 4],
        original[at * 4 + 1],
        original[at * 4 + 2],
    ];
    let best = { cost: Infinity, a: 0, b: 0, t: 0, by: 1 };
    for (let i = 0; i < refs.length; i++)
        for (let j = 0; j < refs.length; j++)
            for (const t of i === j ? [0] : MIXES.slice(1)) {
                const mix = [0, 1, 2].map(
                    (c) =>
                        refs[i].colour[c] +
                        (refs[j].colour[c] - refs[i].colour[c]) * t
                );
                const { by, off } = shadeTo(colour, mix);
                const cost =
                    off +
                    SHADED * Math.abs(by - 1) +
                    MIXED * Math.min(t, 1 - t);
                if (cost < best.cost)
                    best = { cost, a: refs[i].slot, b: refs[j].slot, t, by };
            }
    write(at, best.a, best.b, best.t, best.by);
}

// --- The print --------------------------------------------------------------

// Summer's print (a picture file in flames) and all it closes in: its
// pink and blue strokes on the front of the tee, joined and filled.
const PRINT = { x0: 438, x1: 606, y0: 560, y1: 778 };
const inPrint = (x: number, y: number) =>
    x >= PRINT.x0 && x <= PRINT.x1 && y >= PRINT.y0 && y <= PRINT.y1;
const box = (PRINT.x1 - PRINT.x0 + 1) * (PRINT.y1 - PRINT.y0 + 1);
let stroke = new Uint8Array(SIZE * SIZE);
for (let y = PRINT.y0; y <= PRINT.y1; y++)
    for (let x = PRINT.x0; x <= PRINT.x1; x++) {
        const [r, g, b] = pixel(x, y);
        if (
            pieceAt[y * SIZE + x] === 1 &&
            ((r - g > 80 && r > 140) || b - r > 60)
        )
            stroke[y * SIZE + x] = 1;
    }
const grow = (mask: Uint8Array, on: number) => {
    const next = mask.slice();
    for (let y = PRINT.y0; y <= PRINT.y1; y++)
        for (let x = PRINT.x0; x <= PRINT.x1; x++) {
            const at = y * SIZE + x;
            for (const [dx, dy] of [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
            ])
                if (inPrint(x + dx, y + dy) && mask[at + dy * SIZE + dx] === on)
                    next[at] = on;
        }
    return next;
};
for (let i = 0; i < 3; i++) stroke = grow(stroke, 1);
// What the strokes close in: whatever the box's edge cannot reach.
const outside = new Uint8Array(SIZE * SIZE);
const queue: number[] = [];
for (let y = PRINT.y0; y <= PRINT.y1; y++)
    for (let x = PRINT.x0; x <= PRINT.x1; x++)
        if (
            (x === PRINT.x0 ||
                x === PRINT.x1 ||
                y === PRINT.y0 ||
                y === PRINT.y1) &&
            !stroke[y * SIZE + x]
        ) {
            outside[y * SIZE + x] = 1;
            queue.push(y * SIZE + x);
        }
while (queue.length) {
    const at = queue.pop();
    const x = at % SIZE;
    const y = (at - x) / SIZE;
    for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ]) {
        const next = at + dy * SIZE + dx;
        if (inPrint(x + dx, y + dy) && !outside[next] && !stroke[next]) {
            outside[next] = 1;
            queue.push(next);
        }
    }
}
let print = new Uint8Array(SIZE * SIZE);
for (let y = PRINT.y0; y <= PRINT.y1; y++)
    for (let x = PRINT.x0; x <= PRINT.x1; x++)
        if (!outside[y * SIZE + x] && pieceAt[y * SIZE + x] === 1)
            print[y * SIZE + x] = 1;
// Back by less than the strokes grew, so their soft edge stays with them.
for (let i = 0; i < 2; i++) print = grow(print, 0);
// Under the print, the tee's shading is taken from round it.
const teeShade = new Float32Array(SIZE * SIZE).fill(1);
const known = new Uint8Array(SIZE * SIZE);
for (let y = PRINT.y0; y <= PRINT.y1; y++)
    for (let x = PRINT.x0; x <= PRINT.x1; x++) {
        const at = y * SIZE + x;
        if (
            !print[at] &&
            (map[at * 4] & 15) === SLOT.TEE &&
            map[at * 4 + 1] === 0
        ) {
            teeShade[at] = (map[at * 4 + 2] / 255) * 2;
            known[at] = 1;
        }
    }
for (let pass = 0; pass < 200; pass++)
    for (let y = PRINT.y0 + 1; y < PRINT.y1; y++)
        for (let x = PRINT.x0 + 1; x < PRINT.x1; x++) {
            const at = y * SIZE + x;
            if (known[at]) continue;
            teeShade[at] =
                (teeShade[at - 1] +
                    teeShade[at + 1] +
                    teeShade[at - SIZE] +
                    teeShade[at + SIZE]) /
                4;
        }
// That is smooth where the tee is brushed: its brushwork is carried in
// from beside the print, mirrored at the box's nearer edge, about the
// shading the box's own edge has.
const teeAt = (x: number, y: number) => {
    const at = y * SIZE + x;
    return x >= 0 &&
        x < SIZE &&
        pieceAt[at] === 1 &&
        !print[at] &&
        (map[at * 4] & 15) === SLOT.TEE &&
        map[at * 4 + 1] === 0
        ? (map[at * 4 + 2] / 255) * 2
        : null;
};
const blurred = (x: number, y: number) => {
    let sum = 0;
    let n = 0;
    for (let dy = -6; dy <= 6; dy += 2)
        for (let dx = -6; dx <= 6; dx += 2) {
            const s = teeAt(x + dx, y + dy);
            if (s !== null) {
                sum += s;
                n++;
            }
        }
    return n ? sum / n : null;
};
for (let y = PRINT.y0; y <= PRINT.y1; y++)
    for (let x = PRINT.x0; x <= PRINT.x1; x++) {
        const at = y * SIZE + x;
        if (!print[at]) continue;
        const mirrored =
            x - PRINT.x0 < PRINT.x1 - x ? 2 * PRINT.x0 - x : 2 * PRINT.x1 - x;
        const brush = teeAt(mirrored, y);
        const smooth = blurred(mirrored, y);
        if (brush !== null && smooth !== null) teeShade[at] += brush - smooth;
    }
let printed = 0;
for (let at = 0; at < SIZE * SIZE; at++)
    if (print[at]) {
        write(at, SLOT.PRINT, SLOT.TEE, 0, teeShade[at]);
        printed++;
    }
console.log(`print: ${printed} pixels of the ${box} in its box`);

// --- Round each piece's edge ------------------------------------------------

// A pixel just outside a piece is still read where it meets its edge:
// it is painted as the piece next to it is.
for (let pass = 0; pass < 4; pass++) {
    const was = map.slice();
    for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) {
            const at = y * SIZE + x;
            if (was[at * 4 + 3]) continue;
            for (const [dx, dy] of [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
            ]) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
                const near = (ny * SIZE + nx) * 4;
                if (!was[near + 3]) continue;
                for (let c = 0; c < 4; c++) map[at * 4 + c] = was[near + c];
                break;
            }
        }
}

// --- Plain colours, for what is made here ------------------------------------

/** A free rectangle of the map, away from every piece. */
function room(width: number, height: number, margin = 6) {
    const taken = (x: number, y: number) => map[(y * SIZE + x) * 4 + 3] !== 0;
    for (let y = margin; y + height + margin < SIZE; y += 4)
        for (let x = margin; x + width + margin < SIZE; x += 4) {
            let free = true;
            for (let yy = y - margin; free && yy < y + height + margin; yy++)
                for (let xx = x - margin; xx < x + width + margin; xx++)
                    if (taken(xx, yy)) {
                        free = false;
                        break;
                    }
            if (free) return { x, y };
        }
    throw new Error("No room left on the map");
}
const fill = (
    x0: number,
    y0: number,
    width: number,
    height: number,
    slot: number,
    by: (x: number) => number
) => {
    for (let y = y0; y < y0 + height; y++)
        for (let x = x0; x < x0 + width; x++)
            write(y * SIZE + x, slot, slot, 0, by(x - x0));
};
const centre = (
    at: { x: number; y: number },
    width: number,
    height: number
): [number, number] => [(at.x + width / 2) / SIZE, (at.y + height / 2) / SIZE];
// Shoes: a strip from darker to lighter, each corner of a shoe where its
// own shading is.
const STRIP = { width: 64, height: 8, from: 0.5, to: 1.5 };
const strip = room(STRIP.width, STRIP.height);
fill(
    strip.x,
    strip.y,
    STRIP.width,
    STRIP.height,
    SLOT.SHOES,
    (x) => STRIP.from + ((STRIP.to - STRIP.from) * (x + 0.5)) / STRIP.width
);
const shoeUvs: number[] = [];
for (let t = 0; t < triangleCount; t++) {
    if (pieces[t] !== "f") continue;
    for (let k = 0; k < 3; k++) {
        const v = index[t * 3 + k];
        const { by } = shadeTo(
            texel(uv[v * 2], uv[v * 2 + 1]),
            SUMMER_SLOT_COLOURS[SLOT.SHOES]
        );
        const along = Math.min(
            1,
            Math.max(0, (by - STRIP.from) / (STRIP.to - STRIP.from))
        );
        shoeUvs.push(
            +((strip.x + 1 + along * (STRIP.width - 2)) / SIZE).toFixed(5),
            +((strip.y + STRIP.height / 2) / SIZE).toFixed(5)
        );
    }
}
const SWATCH = 12;
const lens = room(SWATCH, SWATCH);
fill(lens.x, lens.y, SWATCH, SWATCH, SLOT.LENS, () => 1);
const mark = room(SWATCH, SWATCH);
fill(mark.x, mark.y, SWATCH, SWATCH, SLOT.MARK, () => 1);

// --- The head and the shades --------------------------------------------------

const verticesOf = (piece: string) => [
    ...new Set(
        pieces.flatMap((p, t) =>
            p === piece ? [0, 1, 2].map((k) => index[t * 3 + k]) : []
        )
    ),
];
const pointOf = (v: number): [number, number, number] => [
    position[v * 3],
    position[v * 3 + 1],
    position[v * 3 + 2],
];
const head = verticesOf("h").map(pointOf);
const lo = [0, 1, 2].map((c) => Math.min(...head.map((p) => p[c])));
const hi = [0, 1, 2].map((c) => Math.max(...head.map((p) => p[c])));
const headCentre = [0, 1, 2].map((c) => (lo[c] + hi[c]) / 2) as [
    number,
    number,
    number
];
const radius =
    head.reduce(
        (sum, p) => sum + Math.hypot(...p.map((x, c) => x - headCentre[c])),
        0
    ) / head.length;
const shades = verticesOf("s").map(pointOf);
const front = Math.min(...shades.map((p) => p[2]));
const face = shades.filter((p) => p[2] < front + 0.04);
// Summer's painter shaded the head under its shades, and other shades
// (or none) would show that shadow. Round where they are, the head's
// shading is taken from the head beyond.
const shadow = {
    x: Math.max(...face.map((p) => Math.abs(p[0]))) + 0.05,
    top: Math.max(...face.map((p) => p[1])) + 0.03,
    bottom: Math.min(...face.map((p) => p[1])) - 0.06,
};
const under = new Uint8Array(SIZE * SIZE);
let box0 = [SIZE, SIZE, 0, 0];
for (let t = 0; t < triangleCount; t++) {
    if (pieces[t] !== "h") continue;
    const corners = [0, 1, 2].map((k) => pointOf(index[t * 3 + k]));
    raster(t, (at, w) => {
        if (pieceAt[at] !== PIECE_CODE.h) return;
        const p = [0, 1, 2].map(
            (c) =>
                w[0] * corners[0][c] +
                w[1] * corners[1][c] +
                w[2] * corners[2][c]
        );
        if (p[2] > headCentre[2] - radius * 0.2) return;
        if (
            Math.abs(p[0] - headCentre[0]) > shadow.x ||
            p[1] > shadow.top ||
            p[1] < shadow.bottom
        )
            return;
        under[at] = 1;
        const x = at % SIZE;
        const y = (at - x) / SIZE;
        box0 = [
            Math.min(box0[0], x),
            Math.min(box0[1], y),
            Math.max(box0[2], x),
            Math.max(box0[3], y),
        ];
    });
}
{
    const lit = new Float32Array(SIZE * SIZE);
    for (let at = 0; at < SIZE * SIZE; at++)
        lit[at] = (map[at * 4 + 2] / 255) * 2;
    const [x0, y0, x1, y1] = [
        box0[0] - 2,
        box0[1] - 2,
        box0[2] + 2,
        box0[3] + 2,
    ];
    for (let pass = 0; pass < 600; pass++)
        for (let y = Math.max(1, y0); y <= Math.min(SIZE - 2, y1); y++)
            for (let x = Math.max(1, x0); x <= Math.min(SIZE - 2, x1); x++) {
                const at = y * SIZE + x;
                if (!under[at]) continue;
                let sum = 0;
                let n = 0;
                for (const near of [at - 1, at + 1, at - SIZE, at + SIZE])
                    if (pieceAt[near] === PIECE_CODE.h) {
                        sum += lit[near];
                        n++;
                    }
                if (n) lit[at] = sum / n;
            }
    let unshaded = 0;
    for (let at = 0; at < SIZE * SIZE; at++)
        if (under[at]) {
            write(at, SLOT.SKIN, SLOT.SKIN, 0, lit[at]);
            unshaded++;
        }
    console.log(
        `head: ${unshaded} pixels round the shades shaded as the head beyond`
    );
}
// The middle of each painted cross, on the shades.
const marks: number[][] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
];
for (let t = 0; t < triangleCount; t++) {
    if (pieces[t] !== "s") continue;
    const corners = [0, 1, 2].map((k) => pointOf(index[t * 3 + k]));
    raster(t, (at, w) => {
        if (
            (map[at * 4] & 15) !== SLOT.PAINTED_MARK &&
            map[at * 4] >> 4 !== SLOT.PAINTED_MARK
        )
            return;
        const p = [0, 1, 2].map(
            (c) =>
                w[0] * corners[0][c] +
                w[1] * corners[1][c] +
                w[2] * corners[2][c]
        );
        if (p[2] > front + 0.04) return;
        const side = marks[p[0] < 0 ? 0 : 1];
        for (let c = 0; c < 3; c++) side[c] += p[c];
        side[3]++;
    });
}
if (!marks[0][3] || !marks[1][3])
    throw new Error("No crosses found on the shades");
const round = (x: number) => +x.toFixed(4);
const data: SummerKitData = {
    version: 1,
    size: SIZE,
    pieces: pieces.join(""),
    shoeUvs,
    swatches: {
        lens: centre(lens, SWATCH, SWATCH),
        mark: centre(mark, SWATCH, SWATCH),
    },
    head: {
        centre: headCentre.map(round) as [number, number, number],
        radius: round(radius),
    },
    shades: {
        front: round(front),
        lenses: marks
            .sort((a, b) => a[0] / a[3] - b[0] / b[3])
            .map((m) => [0, 1, 2].map((c) => round(m[c] / m[3]))) as [
            [number, number, number],
            [number, number, number]
        ],
        top: round(Math.max(...face.map((p) => p[1]))),
        bottom: round(Math.min(...face.map((p) => p[1]))),
        width: round(
            Math.max(...face.map((p) => p[0])) -
                Math.min(...face.map((p) => p[0]))
        ),
    },
};

const png = new PNG({ width: SIZE, height: SIZE });
png.data = Buffer.from(map);
writeFileSync(
    path.join(MODELS, "summer-kit.png"),
    PNG.sync.write(png, { colorType: 6 })
);
writeFileSync(
    path.join(MODELS, "summer-kit.json"),
    JSON.stringify(data) + "\n"
);
console.log("wrote summer-kit.png and summer-kit.json", {
    head: data.head,
    shades: data.shades,
    swatches: data.swatches,
});

// --- How it paints -------------------------------------------------------------

if (values.preview) {
    const out = path.resolve(values.preview);
    mkdirSync(out, { recursive: true });
    const save = (name: string, pixels: Uint8Array) => {
        const picture = new PNG({ width: SIZE, height: SIZE });
        picture.data = Buffer.from(pixels);
        writeFileSync(path.join(out, `${name}.png`), PNG.sync.write(picture));
    };
    // Every slot repainted in Summer's own colour: the map alone.
    const again = paintSummer(
        map,
        original,
        SUMMER_SLOT_COLOURS.map((c) => [...c] as Rgb),
        true
    );
    let worst = 0;
    let off = 0;
    let shown = 0;
    const errors = new Uint8Array(SIZE * SIZE * 4);
    for (let at = 0; at < SIZE * SIZE; at++) {
        if (!pieceAt[at]) continue;
        shown++;
        const d = Math.max(
            ...[0, 1, 2].map((c) =>
                Math.abs(again[at * 4 + c] - original[at * 4 + c])
            )
        );
        worst = Math.max(worst, d);
        if (d > 12) off++;
        errors[at * 4] =
            errors[at * 4 + 1] =
            errors[at * 4 + 2] =
                Math.min(255, d * 4);
        errors[at * 4 + 3] = 255;
    }
    console.log(
        `repainted in Summer's colours: ${off} of ${shown} shown pixels more than 12 of 255 off; worst ${worst}`
    );
    save("again", again);
    save("errors", errors);
    const kinds = new Uint8Array(SIZE * SIZE * 4);
    const KIND: Rgb[] = [
        [230, 40, 110],
        [255, 140, 0],
        [200, 120, 40],
        [240, 240, 240],
        [40, 110, 255],
        [20, 30, 80],
        [170, 170, 170],
        [0, 200, 255],
        [90, 60, 40],
        [10, 10, 10],
        [255, 255, 0],
        [255, 255, 255],
        [0, 220, 90],
    ];
    for (let at = 0; at < SIZE * SIZE; at++) {
        if (!map[at * 4 + 3]) continue;
        const k = KIND[map[at * 4] & 15];
        kinds.set([...k, 255], at * 4);
    }
    save("slots", kinds);
    const paint = (colours: Partial<Record<number, Rgb>>) =>
        paintSummer(
            map,
            original,
            SUMMER_SLOT_COLOURS.map((_, slot) => colours[slot] ?? null),
            false
        );
    save(
        "repainted",
        paint({
            [SLOT.SKIN]: [243, 160, 30],
            [SLOT.ARM]: [30, 130, 80],
            [SLOT.LEG]: [243, 160, 30],
            [SLOT.TEE]: [30, 130, 80],
            [SLOT.LINES]: [240, 220, 60],
            [SLOT.BOTTOMS]: [190, 150, 230],
            [SLOT.SOCKS]: [245, 245, 235],
            [SLOT.STRIPES]: [220, 40, 40],
            [SLOT.SHOES]: [240, 240, 240],
            [SLOT.LENS]: [120, 40, 200],
            [SLOT.PAINTED_MARK]: [250, 220, 0],
        })
    );
    console.log("previews in", out);
}
