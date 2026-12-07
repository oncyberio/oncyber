// Writes a person's bare body in motion for a cloth simulator: one
// body.npz a person, holding `vertices` (frames x vertices x 3, metres),
// `body_triangles` and `timestamps` (seconds).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
    placeJoints,
    shapePerson,
} from "../../../frontend/features/human-avatar/person";
import {
    MOTIONS,
    posePerson,
} from "../../../frontend/features/human-avatar/pose";
import { readData, readPeople, shapeOf } from "./common";

const [dataDir, listFile, outDir, only, motionName = "settle"] =
    process.argv.slice(2);
const rate = Number(process.env.RATE ?? 300);
const seconds = Number(
    process.env.SECONDS ?? (motionName === "walk" ? 3 : 1.5)
);
const motion = MOTIONS[motionName];
if (!motion)
    throw new Error(
        `no motion ${motionName}: ${Object.keys(MOTIONS).join(", ")}`
    );
const data = await readData(dataDir);

/** One array as a .npy file. */
function npy(values: Float32Array | Int32Array, shape: number[]): Buffer {
    const descr = values instanceof Float32Array ? "<f4" : "<i4";
    let header = `{'descr': '${descr}', 'fortran_order': False, 'shape': (${shape.join(
        ", "
    )}${shape.length === 1 ? "," : ""}), }`;
    header += " ".repeat((64 - ((10 + header.length + 1) % 64)) % 64) + "\n";
    const head = Buffer.alloc(10);
    head.write("\x93NUMPY", 0, "latin1");
    head[6] = 1;
    head[7] = 0;
    head.writeUInt16LE(header.length, 8);
    return Buffer.concat([
        head,
        Buffer.from(header, "latin1"),
        Buffer.from(values.buffer, values.byteOffset, values.byteLength),
    ]);
}

/** Files packed as an .npz (a zip archive, each file deflated). */
function npz(files: Record<string, Buffer>): Buffer {
    const parts: Buffer[] = [];
    const directory: Buffer[] = [];
    let offset = 0;
    for (const [name, bytes] of Object.entries(files)) {
        const packed = zlib.deflateRawSync(bytes, { level: 6 });
        const crc = zlib.crc32(bytes);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(8, 8);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(bytes.length, 22);
        local.writeUInt16LE(name.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(8, 10);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(packed.length, 20);
        central.writeUInt32LE(bytes.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt32LE(offset, 42);
        parts.push(local, Buffer.from(name), packed);
        directory.push(central, Buffer.from(name));
        offset += 30 + name.length + packed.length;
    }
    const size = directory.reduce((t, b) => t + b.length, 0);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(files).length, 8);
    end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(size, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, ...directory, end]);
}

for (const spec of readPeople(listFile, only)) {
    const { head, body } = shapeOf(data, spec);
    const p = shapePerson(data, head, body);
    // Feet on the ground, as tall as asked, bare.
    let ground = Infinity;
    for (let v = 0; v < data.meta.nSrc; v++)
        ground = Math.min(ground, p[v * 3 + 1]);
    const stature = spec.stature ?? 1;
    for (let v = 0; v < data.meta.nSrc; v++) {
        p[v * 3] *= stature;
        p[v * 3 + 1] = (p[v * 3 + 1] - ground) * stature;
        p[v * 3 + 2] *= stature;
    }
    const at = placeJoints(data, p);
    // The skin alone, its vertices joined across the picture's seams.
    const skin = data.meta.groups[0];
    const used = new Int32Array(data.meta.nSrc).fill(-1);
    const from: number[] = [];
    const triangles = new Int32Array(skin.count);
    for (let i = 0; i < skin.count; i++) {
        const v = data.weld[data.src[data.index[skin.start + i]]];
        if (used[v] < 0) {
            used[v] = from.length;
            from.push(v);
        }
        triangles[i] = used[v];
    }
    const frames = Math.round(seconds * rate) + 1;
    const vertices = new Float32Array(frames * from.length * 3);
    const timestamps = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
        timestamps[f] = f / rate;
        const posed = posePerson(data, p, at, motion(f / rate));
        from.forEach((v, i) => {
            const o = (f * from.length + i) * 3;
            vertices[o] = posed[v * 3] * 0.01;
            vertices[o + 1] = posed[v * 3 + 1] * 0.01;
            vertices[o + 2] = posed[v * 3 + 2] * 0.01;
        });
    }
    const dir = path.join(outDir, spec.name);
    fs.mkdirSync(dir, { recursive: true });
    const bytes = npz({
        "vertices.npy": npy(vertices, [frames, from.length, 3]),
        "body_triangles.npy": npy(triangles, [skin.count / 3, 3]),
        "timestamps.npy": npy(timestamps, [frames]),
    });
    fs.writeFileSync(path.join(dir, "body.npz"), bytes);
    console.log(
        `${spec.name}: ${motionName}, ${frames} frames at ${rate} a second, ` +
            `${from.length} vertices, ${skin.count / 3} triangles, ` +
            `${(bytes.length / 1048576).toFixed(1)} MB`
    );
}
