/**
 * For tests: reads the Regulars' own files from the site's public folder.
 * An avatar file or the kit (binary glTF), an avatar's picture (PNG) and a
 * sheet of the kit (KTX2).
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { readRegularsSheet } from "./ktx2";

export const REGULARS_FOLDER = path.join(
    __dirname,
    "..",
    "..",
    "public",
    "models",
    "regulars"
);

type Numbers = Uint8Array | Uint16Array | Uint32Array | Float32Array;

/** A binary glTF: its JSON, an accessor's numbers and an image's bytes. */
export function readGlb(name: string) {
    const data = fs.readFileSync(path.join(REGULARS_FOLDER, name));
    const jsonLength = data.readUInt32LE(12);
    const json = JSON.parse(data.toString("utf8", 20, 20 + jsonLength));
    const bin = data.subarray(20 + jsonLength + 8);
    const array = (index: number): Numbers => {
        const accessor = json.accessors[index];
        const view = json.bufferViews[accessor.bufferView];
        const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[
            accessor.type as string
        ];
        const Type = {
            5121: Uint8Array,
            5123: Uint16Array,
            5125: Uint32Array,
            5126: Float32Array,
        }[accessor.componentType as number];
        const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
        return new Type(
            bin.buffer.slice(
                bin.byteOffset + start,
                bin.byteOffset +
                    start +
                    accessor.count * size * Type.BYTES_PER_ELEMENT
            )
        );
    };
    const image = (index: number) => {
        const view = json.bufferViews[json.images[index].bufferView];
        return bin.subarray(
            view.byteOffset || 0,
            (view.byteOffset || 0) + view.byteLength
        );
    };
    return { json, array, image };
}

/** 8-bit RGB, not interlaced: what the wardrobe wrote into each file. */
export function readPng(data: Buffer) {
    let at = 8;
    let width = 0;
    let height = 0;
    const parts: Buffer[] = [];
    let packedSize = 0;
    while (at < data.length) {
        const size = data.readUInt32BE(at);
        const type = data.toString("ascii", at + 4, at + 8);
        const body = data.subarray(at + 8, at + 8 + size);
        if (type === "IHDR") {
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            if (body[8] !== 8 || body[9] !== 2 || body[12] !== 0)
                throw new Error("Unexpected picture format");
        } else if (type === "IDAT") {
            parts.push(body);
            packedSize += size;
        }
        at += 12 + size;
    }
    const packed = new Uint8Array(packedSize);
    let filled = 0;
    for (const part of parts) {
        packed.set(part, filled);
        filled += part.length;
    }
    const raw = zlib.inflateSync(packed);
    const stride = width * 3;
    const pixels = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)];
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) {
            const left = x >= 3 ? pixels[y * stride + x - 3] : 0;
            const up = y ? pixels[(y - 1) * stride + x] : 0;
            const corner = y && x >= 3 ? pixels[(y - 1) * stride + x - 3] : 0;
            let predicted = 0;
            if (filter === 1) predicted = left;
            else if (filter === 2) predicted = up;
            else if (filter === 3) predicted = (left + up) >> 1;
            else if (filter === 4) {
                const p = left + up - corner;
                const a = Math.abs(p - left);
                const b = Math.abs(p - up);
                const c = Math.abs(p - corner);
                predicted = a <= b && a <= c ? left : b <= c ? up : corner;
            }
            pixels[y * stride + x] = (line[x] + predicted) & 255;
        }
    }
    return { width, height, pixels };
}

/** One of the kit's sheets, as the site reads it. */
export const readSheet = (name: string) =>
    readRegularsSheet(
        new Uint8Array(fs.readFileSync(path.join(REGULARS_FOLDER, name)))
    );
