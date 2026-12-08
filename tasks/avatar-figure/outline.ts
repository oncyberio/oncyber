/**
 * Lays the outline of a model (a GLB, such as one a generator made of
 * the character) over the mannequin's, from the front and from the
 * side, so the mannequin's numbers can be fitted to it by measure rather
 * than by eye.
 *
 *   npm run outline -- model.glb               # a whole figure
 *   npm run outline -- bust.glb --bust         # head and shoulders
 *   npm run outline -- model.glb --set head.length=0.24
 *   npm run outline -- model.glb --turn 90     # if it faces +x
 *
 * The model is stood up as the mannequin stands (on y = 0, facing +z).
 * A whole figure is scaled to the mannequin's height; a bust is scaled
 * so its head is as wide as the mannequin's, its crown at the
 * mannequin's crown, so what differs is the head's shape, not its size.
 *
 * It prints the two outlines side by side every centimetre down the head
 * and neck, the head's length over its width for each, and writes
 * `out/outline/<name>.png`: the model's outline in grey, the mannequin's
 * in colour, front and side. `--set` tries other proportions (as in
 * `MANNEQUIN`, the value JSON; repeatable). Beside the picture,
 * `<name>.fit.json` says how the model was stood, for `npm run mannequin
 * -- --glb model.glb --fit out/outline/<name>.fit.json`, which draws it
 * with the character's skin from the same cameras.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        bust: { type: "boolean", default: false },
        set: { type: "string", multiple: true, default: [] },
        out: { type: "string" },
        turn: { type: "string", default: "0" },
    },
});
const file = positionals[0];
if (!file) throw new Error("Give a GLB: npm run outline -- model.glb");

// ---- The model: every triangle of every mesh, as the file places it.

type Tri = Float64Array; // 9 numbers a triangle

function readGlb(buffer: Buffer): Tri {
    if (buffer.readUInt32LE(0) !== 0x46546c67) throw new Error("Not a GLB");
    const jsonLength = buffer.readUInt32LE(12);
    const json = JSON.parse(buffer.toString("utf8", 20, 20 + jsonLength));
    const binStart = 20 + jsonLength + 8;
    const bin = buffer.subarray(binStart);
    if (JSON.stringify(json.extensionsUsed || []).includes("draco"))
        throw new Error("Draco-packed GLBs are not read; unpack it first");
    const accessor = (index: number) => {
        const a = json.accessors[index];
        const view = json.bufferViews[a.bufferView];
        const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
        const Kind = {
            5126: Float32Array,
            5125: Uint32Array,
            5123: Uint16Array,
            5121: Uint8Array,
        }[a.componentType];
        const stride = view.byteStride || size * Kind.BYTES_PER_ELEMENT;
        const start = (view.byteOffset || 0) + (a.byteOffset || 0);
        const out = new Float64Array(a.count * size);
        const data = new DataView(bin.buffer, bin.byteOffset);
        for (let i = 0; i < a.count; i++)
            for (let c = 0; c < size; c++) {
                const at = start + i * stride + c * Kind.BYTES_PER_ELEMENT;
                out[i * size + c] =
                    Kind === Float32Array
                        ? data.getFloat32(at, true)
                        : Kind === Uint32Array
                        ? data.getUint32(at, true)
                        : Kind === Uint16Array
                        ? data.getUint16(at, true)
                        : data.getUint8(at);
            }
        return out;
    };
    const triangles: number[] = [];
    const visit = (nodeIndex: number, parent: number[]) => {
        const node = json.nodes[nodeIndex];
        const matrix = multiply(parent, nodeMatrix(node));
        if (node.mesh !== undefined)
            for (const primitive of json.meshes[node.mesh].primitives) {
                if ((primitive.mode ?? 4) !== 4) continue;
                const p = accessor(primitive.attributes.POSITION);
                const count = p.length / 3;
                const index =
                    primitive.indices !== undefined
                        ? accessor(primitive.indices)
                        : Float64Array.from({ length: count }, (_, i) => i);
                for (const i of index) {
                    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
                    triangles.push(
                        matrix[0] * x +
                            matrix[4] * y +
                            matrix[8] * z +
                            matrix[12],
                        matrix[1] * x +
                            matrix[5] * y +
                            matrix[9] * z +
                            matrix[13],
                        matrix[2] * x +
                            matrix[6] * y +
                            matrix[10] * z +
                            matrix[14]
                    );
                }
            }
        for (const child of node.children || []) visit(child, matrix);
    };
    const scene = json.scenes[json.scene || 0];
    for (const root of scene.nodes) visit(root, IDENTITY);
    return Float64Array.from(triangles);
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function nodeMatrix(node: Record<string, number[]>): number[] {
    if (node.matrix) return node.matrix;
    const [tx, ty, tz] = node.translation || [0, 0, 0];
    const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
    const [sx, sy, sz] = node.scale || [1, 1, 1];
    return [
        (1 - 2 * (y * y + z * z)) * sx,
        2 * (x * y + z * w) * sx,
        2 * (x * z - y * w) * sx,
        0,
        2 * (x * y - z * w) * sy,
        (1 - 2 * (x * x + z * z)) * sy,
        2 * (y * z + x * w) * sy,
        0,
        2 * (x * z + y * w) * sz,
        2 * (y * z - x * w) * sz,
        (1 - 2 * (x * x + y * y)) * sz,
        0,
        tx,
        ty,
        tz,
        1,
    ];
}
function multiply(a: number[], b: number[]): number[] {
    const out = new Array(16).fill(0);
    for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++)
            for (let k = 0; k < 4; k++)
                out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return out;
}

/** Where a level cuts the model: the outline's extremes at height `y`. */
interface Cut {
    /** Half its width from the front, round the middle line. */
    half: number;
    /** How far forward its front, and back its back, come. */
    front: number;
    back: number;
    /**
     * Half the trunk's width alone: out from the middle to the first
     * gap, so arms held away from the body are left out.
     */
    trunk: number;
}

/** Out from the smallest of `xs` to the first gap wider than `gap`. */
function trunkOf(xs: number[], gap: number) {
    xs.sort((a, b) => a - b);
    let edge = xs[0];
    for (const x of xs) {
        if (x - edge > gap) break;
        edge = x;
    }
    return edge;
}

function cutModel(tri: Tri, y: number, middle: number): Cut | null {
    let half = -Infinity;
    let front = -Infinity;
    let back = Infinity;
    const xs: number[] = [];
    const take = (x: number, z: number) => {
        xs.push(Math.abs(x - middle));
        half = Math.max(half, Math.abs(x - middle));
        front = Math.max(front, z);
        back = Math.min(back, z);
    };
    for (let t = 0; t < tri.length; t += 9) {
        for (let e = 0; e < 3; e++) {
            const a = t + e * 3;
            const b = t + ((e + 1) % 3) * 3;
            const [ya, yb] = [tri[a + 1], tri[b + 1]];
            if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
            const s = (y - ya) / (yb - ya);
            take(
                tri[a] + (tri[b] - tri[a]) * s,
                tri[a + 2] + (tri[b + 2] - tri[a + 2]) * s
            );
        }
    }
    return half === -Infinity
        ? null
        : { half, front, back, trunk: trunkOf(xs, 0.025) };
}

// ---- The mannequin, built for Node from the app's own code.

const need = createRequire(import.meta.url);
const { build } = need("esbuild") as typeof import("esbuild");
const baseModule = path.join(HERE, "out", "mannequin-base.mjs");
await build({
    entryPoints: [
        path.join(
            HERE,
            "../../frontend/features/procedural-avatar/mannequin/base.ts"
        ),
    ],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: baseModule,
    logLevel: "error",
});
const { mannequinBase, MANNEQUIN } = await import(baseModule);
const proportions = structuredClone(MANNEQUIN);
for (const change of values.set) {
    const at = change.indexOf("=");
    const keys = change.slice(0, at).split(".");
    let into = proportions;
    for (const key of keys.slice(0, -1)) into = into[key];
    into[keys.at(-1)] = JSON.parse(change.slice(at + 1));
}
const base = mannequinBase(proportions);
const surface = (x: number, y: number, z: number) =>
    base.surface.eval(x, y, z) as number;

/** March in from `far` along one axis to the surface; null if it misses. */
function march(
    at: (s: number) => number,
    far: number,
    near: number
): number | null {
    const sign = Math.sign(near - far);
    let s = far;
    for (let i = 0; i < 200 && (s - near) * sign < 0; i++) {
        const d = at(s);
        if (d < 0.0004) return s;
        s += sign * Math.max(d * 0.8, 0.0005);
    }
    return null;
}

function cutMannequin(y: number): Cut | null {
    let half = -Infinity;
    let front = -Infinity;
    let back = Infinity;
    for (let z = base.min[2]; z <= base.max[2]; z += 0.003) {
        const x = march((s) => surface(s, y, z), base.max[0], 0);
        if (x !== null) half = Math.max(half, x);
    }
    // Every 2 mm out from the middle that is inside at any depth.
    const xs: number[] = [];
    for (let x = 0; x <= base.max[0]; x += 0.002)
        for (let z = base.min[2]; z <= base.max[2]; z += 0.004)
            if (surface(x, y, z) < 0) {
                xs.push(x);
                break;
            }
    for (let x = 0; x <= base.max[0]; x += 0.003) {
        const f = march((s) => surface(x, y, s), base.max[2], base.min[2]);
        if (f === null) continue;
        front = Math.max(front, f);
        back = Math.min(
            back,
            march((s) => surface(x, y, s), base.min[2], base.max[2])
        );
    }
    return half === -Infinity
        ? null
        : { half, front, back, trunk: xs.length ? trunkOf(xs, 0.003) : 0 };
}

// ---- Stand the model where the mannequin stands.

let tri = readGlb(readFileSync(file));
// Turned about the upright to face +z, if the file faces elsewhere.
const turn = (Number(values.turn) * Math.PI) / 180;
if (turn) {
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0; i < tri.length; i += 3) {
        const [x, z] = [tri[i], tri[i + 2]];
        tri[i] = c * x + n * z;
        tri[i + 2] = -n * x + c * z;
    }
}
const bounds = (t: Tri) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < t.length; i++) {
        min[i % 3] = Math.min(min[i % 3], t[i]);
        max[i % 3] = Math.max(max[i % 3], t[i]);
    }
    return { min, max };
};
const crown = proportions.height;
let { min, max } = bounds(tri);
// Its feet (or the bust's foot) on the floor, its middle on x = 0.
const middleX = (min[0] + max[0]) / 2;
let factor: number;
let lift: number;
if (values.bust) {
    // As wide in the head as the mannequin: measure the widest the head
    // gets in its top part, above where the neck narrows it.
    const top = max[1];
    const span = max[1] - min[1];
    let widest = 0;
    for (let y = top - span * 0.02; y > top - span * 0.4; y -= span * 0.004) {
        const cut = cutModel(tri, y, middleX);
        if (cut) widest = Math.max(widest, cut.half);
    }
    factor = proportions.head.width / 2 / widest;
    lift = crown - top * factor;
} else {
    factor = proportions.height / (max[1] - min[1]);
    lift = -min[1] * factor;
}
// Front to back, centred on the skull as the mannequin's is (z = 0 at
// the middle of the skull), so heads overlay.
const skullCut = (y: number) => cutModel(tri, y, middleX);
// The height of the mannequin's skull middle, in the file's units.
const skullAt = (base.head.centre[1] - lift) / factor;
const skull = skullCut(skullAt) ?? { front: 0, back: 0, half: 0 };
const middleZ = (skull.front + skull.back) / 2;
tri = tri.map((v, i) =>
    i % 3 === 0
        ? (v - middleX) * factor
        : i % 3 === 1
        ? v * factor + lift
        : (v - middleZ) * factor + base.head.centre[2]
);
({ min, max } = bounds(tri));

// ---- Cut both every few millimetres and compare.

const fromY = values.bust ? Math.max(min[1], crown - 0.55) : 0.005;
const step = values.bust ? 0.003 : 0.008;
const rows: { y: number; model: Cut | null; mannequin: Cut | null }[] = [];
for (let y = crown - 0.001; y >= fromY; y -= step)
    rows.push({ y, model: cutModel(tri, y, 0), mannequin: cutMannequin(y) });

/**
 * The head, walking down from the crown: the skull's widest, then the
 * narrowest the outline gets below it (the neck) before the shoulders
 * widen it again.
 */
function headOf(key: "model" | "mannequin") {
    let widest = { y: crown, half: 0 };
    let neck = { y: crown, half: Infinity };
    for (const row of rows) {
        const half = row[key]?.half;
        if (half === undefined) continue;
        if (neck.half === Infinity && half >= widest.half) {
            widest = { y: row.y, half };
            continue;
        }
        if (half < Math.min(neck.half, widest.half) - 0.0002)
            neck = { y: row.y, half };
        else if (neck.half !== Infinity && half > neck.half * 1.6) break;
    }
    return { widest, neck };
}

const fmt = (v: number | undefined) =>
    v === undefined ? "    -" : (v * 100).toFixed(1).padStart(5);
console.log(
    `  ${path.basename(file)}: ${
        tri.length / 9
    } triangles, scaled ${factor.toFixed(3)}`
);
console.log(
    "   y (cm) | half-width  model mannequin | front  model mannequin | back  model mannequin"
);
for (const row of rows) {
    if (Math.round(row.y * 1000) % 10 >= step * 1000) continue;
    console.log(
        `  ${fmt(row.y)}   |            ${fmt(row.model?.half)} ${fmt(
            row.mannequin?.half
        )}    |        ${fmt(row.model?.front)} ${fmt(
            row.mannequin?.front
        )}    |       ${fmt(row.model?.back)} ${fmt(row.mannequin?.back)}`
    );
}
for (const key of ["model", "mannequin"] as const) {
    const { widest, neck } = headOf(key);
    console.log(
        `  ${key.padEnd(9)}: head ${fmt(widest.half * 2)} cm wide at ${fmt(
            widest.y
        )}; neck narrowest ${fmt(neck.half * 2)} cm wide at ${fmt(
            neck.y
        )}; crown to neck ${fmt(crown - neck.y)} cm = ${(
            (crown - neck.y) /
            (widest.half * 2)
        ).toFixed(2)} head widths`
    );
}

// How far apart the outlines are, as the root of their mean square gap
// in centimetres: over the head (crown to the model's neck) and below
// it, side to side and front and back. Smaller is closer.
{
    const neckY = headOf("model").neck.y;
    const gaps = (from: number, to: number) => {
        const sums = { half: [0, 0], front: [0, 0], back: [0, 0] };
        for (const row of rows) {
            if (row.y > from || row.y <= to || !row.model || !row.mannequin)
                continue;
            for (const key of ["half", "front", "back"] as const) {
                sums[key][0] += (row.model[key] - row.mannequin[key]) ** 2;
                sums[key][1]++;
            }
        }
        return (["half", "front", "back"] as const)
            .map(
                (key) =>
                    `${key} ${(
                        Math.sqrt(sums[key][0] / Math.max(1, sums[key][1])) *
                        100
                    ).toFixed(2)}`
            )
            .join(", ");
    };
    console.log(`  gap, head: ${gaps(crown, neckY)} cm`);
    console.log(`  gap, neck and shoulders: ${gaps(neckY, neckY - 0.12)} cm`);
    if (!values.bust) {
        // The build: the trunk's half-width down from the neck, arms
        // left out, every 4 cm, and the gap over it.
        console.log("  trunk half-width (cm), model mannequin:");
        let line = "";
        let [sum, count] = [0, 0];
        for (const row of rows) {
            if (row.y > neckY - 0.02 || row.y < 0.7) continue;
            if (!row.model || !row.mannequin) continue;
            sum += (row.model.trunk - row.mannequin.trunk) ** 2;
            count++;
            if (Math.round(row.y * 1000) % 40 >= step * 1000) continue;
            line += `  ${fmt(row.y)}: ${fmt(row.model.trunk)} ${fmt(
                row.mannequin.trunk
            )}\n`;
        }
        console.log(line.trimEnd());
        console.log(
            `  gap, trunk: ${(
                Math.sqrt(sum / Math.max(1, count)) * 100
            ).toFixed(2)} cm`
        );
    }
}

// ---- The picture: front and side, the model grey, the mannequin in
// colour, a centimetre grid behind.

const outDir = path.resolve(values.out || path.join(HERE, "out", "outline"));
mkdirSync(outDir, { recursive: true });
const top = crown + 0.02;
const bottom = fromY - 0.01;
const pxPerM = values.bust ? 1400 : 420;
const panel = (key: "front" | "side") => {
    const width = values.bust ? 0.8 : 1.9;
    const w = width * pxPerM;
    const h = (top - bottom) * pxPerM;
    const X = (v: number) => w / 2 + v * pxPerM;
    const Y = (v: number) => (top - v) * pxPerM;
    const line = (
        pick: (c: Cut) => [number, number],
        which: "model" | "mannequin"
    ) => {
        const left: string[] = [];
        const right: string[] = [];
        for (const row of rows) {
            const cut = row[which];
            if (!cut) continue;
            const [a, b] = pick(cut);
            left.push(`${X(a).toFixed(1)},${Y(row.y).toFixed(1)}`);
            right.unshift(`${X(b).toFixed(1)},${Y(row.y).toFixed(1)}`);
        }
        return [...left, ...right].join(" ");
    };
    const pick =
        key === "front"
            ? (c: Cut): [number, number] => [-c.half, c.half]
            : (c: Cut): [number, number] => [c.back, c.front];
    let grid = "";
    for (let g = Math.ceil(bottom * 100); g <= top * 100; g++)
        grid += `<line x1="0" x2="${w}" y1="${Y(g / 100)}" y2="${Y(
            g / 100
        )}" stroke="${g % 10 ? "#f0f0f0" : "#d8d8d8"}"/>`;
    return {
        w,
        h,
        svg:
            `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
            `<rect width="100%" height="100%" fill="#fff"/>${grid}` +
            `<polygon points="${line(
                pick,
                "model"
            )}" fill="#00000018" stroke="#555" stroke-width="2"/>` +
            `<polygon points="${line(
                pick,
                "mannequin"
            )}" fill="none" stroke="#e0508a" stroke-width="2"/>` +
            `<text x="12" y="28" font-family="sans-serif" font-size="20" fill="#333">${key}: model grey, mannequin pink</text></svg>`,
    };
};
const front = panel("front");
const side = panel("side");
const html =
    `<!doctype html><body style="margin:0;display:flex">` +
    front.svg +
    side.svg +
    `</body>`;
const { chromium } = need("playwright") as typeof import("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({
    viewport: {
        width: Math.ceil(front.w + side.w),
        height: Math.ceil(front.h),
    },
});
await page.setContent(html);
const picture = path.join(
    outDir,
    `${path.basename(file, path.extname(file))}.png`
);
await page.screenshot({ path: picture });
await browser.close();
writeFileSync(picture.replace(/\.png$/, ".json"), JSON.stringify(rows));
// How the model was stood where the mannequin stands, for the mannequin
// command's --glb: p' = p * scale + offset.
writeFileSync(
    picture.replace(/\.png$/, ".fit.json"),
    JSON.stringify({
        turn,
        scale: factor,
        offset: [
            -middleX * factor,
            lift,
            -middleZ * factor + base.head.centre[2],
        ],
    })
);
console.log(`Wrote ${path.relative(process.cwd(), picture)}`);
