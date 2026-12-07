// Makes avatar files from the built data: one .vrm a person in the list.
import fs from "node:fs";
import path from "node:path";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import {
    EYE_BLUE,
    EYE_BROWN,
    EYE_GREEN,
} from "../../../frontend/features/human-avatar/eyeball";
import { avatarParts } from "../../../frontend/features/human-avatar/export";
import type {
    Encode,
    Thin,
} from "../../../frontend/features/human-avatar/export";
import { HAIR_STYLES } from "../../../frontend/features/human-avatar/hair";
import { OUTFITS } from "../../../frontend/features/human-avatar/outfit";
import { readData, readPeople, shapeOf } from "./common";
import { writeVrm } from "../../../frontend/features/human-avatar/vrm";

const [dataDir, listFile, outDir, only] = process.argv.slice(2);
const data = await readData(dataDir);
const specs = readPeople(listFile, only);
fs.mkdirSync(outDir, { recursive: true });

const encode: Encode = async (texels, width, height, kind) => {
    const image = sharp(
        Buffer.from(texels.buffer, texels.byteOffset, texels.byteLength),
        {
            raw: { width, height, channels: 4 },
        }
    );
    if (kind === "hair")
        return {
            mime: "image/png",
            bytes: new Uint8Array(
                await image.png({ compressionLevel: 9 }).toBuffer()
            ),
        };
    const quality = kind === "colour" ? 88 : kind === "normal" ? 90 : 80;
    return {
        mime: "image/jpeg",
        bytes: new Uint8Array(
            await image
                .removeAlpha()
                .jpeg({
                    quality,
                    chromaSubsampling: kind === "normal" ? "4:4:4" : "4:2:0",
                    mozjpeg: true,
                })
                .toBuffer()
        ),
    };
};

// Fewer triangles over the same vertices. Normals and the pictures'
// coordinates count toward what a removal costs, so that seams and
// painted edges stay where they are.
await MeshoptSimplifier.ready;
const thin: Thin = (mesh, triangles) => {
    const count = mesh.position.length / 3;
    const extra = new Float32Array(count * 5);
    for (let v = 0; v < count; v++) {
        extra.set(mesh.normal.subarray(v * 3, v * 3 + 3), v * 5);
        extra.set(mesh.uv.subarray(v * 2, v * 2 + 2), v * 5 + 3);
    }
    const [index] = MeshoptSimplifier.simplifyWithAttributes(
        mesh.index,
        mesh.position,
        3,
        extra,
        5,
        [0.4, 0.4, 0.4, 1.5, 1.5],
        null,
        triangles * 3,
        0.05,
        ["LockBorder"]
    );
    return index;
};
// LIGHT sets the light version's skin triangles; 0 makes none.
const lightTriangles = Number(process.env.LIGHT ?? 7000);

const eyes = { brown: EYE_BROWN, blue: EYE_BLUE, green: EYE_GREEN };
for (const spec of specs)
    for (const light of lightTriangles ? [false, true] : [false]) {
        const started = Date.now();
        const { head, body } = shapeOf(data, spec);
        const parts = await avatarParts(
            data,
            {
                name: spec.name,
                head,
                body,
                skin: spec.skin as never,
                eyes: eyes[spec.eyes ?? "brown"],
                freckles: spec.freckles,
                hair: spec.hair ? HAIR_STYLES[spec.hair] : undefined,
                outfit: spec.outfit ? OUTFITS[spec.outfit] : undefined,
                seed: spec.head ?? 1,
                stature: spec.stature,
                size: light ? 1024 : spec.size ?? 2048,
                light: light ? { triangles: lightTriangles, thin } : undefined,
            },
            encode,
            {
                // The shapes come from two openly licensed scan-derived models.
                thirdPartyLicenses:
                    "Head shape: GNM Head (Google), Apache-2.0. Body shape and skeleton: MHR (Meta), Apache-2.0.",
            }
        );
        const bytes = writeVrm({ ...parts.input, compact: !process.env.PLAIN });
        const label = spec.name + (light ? ".light" : "");
        const file = path.join(outDir, `${label}.vrm`);
        fs.writeFileSync(file, bytes);
        if (process.env.PICTURES && !light) {
            const size = parts.baked.size;
            for (const kind of ["colour", "normal", "rough"] as const)
                await sharp(Buffer.from(parts.baked[kind]), {
                    raw: { width: size, height: size, channels: 4 },
                })
                    .removeAlpha()
                    .jpeg({ quality: 85 })
                    .toFile(path.join(outDir, `${spec.name}_${kind}.jpg`));
        }
        const sizes = parts.input.images.map((i) =>
            Math.round(i.bytes.length / 1024)
        );
        console.log(
            `${label}: ${(bytes.length / 1048576).toFixed(2)} MB, ${
                parts.triangles
            } + ${parts.hairTriangles} hair triangles, ` +
                `${parts.input.meshes.length} draws, pictures ${sizes.join(
                    " + "
                )} KB, ${((Date.now() - started) / 1000).toFixed(1)} s`
        );
    }
