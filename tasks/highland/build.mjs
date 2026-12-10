// Builds the Highland cottage scene for Oncyber.
//
//   node build.mjs [--textures <dir>] [--out <dir>] [--rays 32]
//
// Writes <out>/scene.glb (the room model) and <out>/scene.json (spawn,
// fog and background colour). Textures come from tools/prepare.py.
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { buildScene } from "./lib/scene.mjs";
import { lightPart, occluders, preparePart } from "./lib/bake.mjs";
import { save, writeGlb } from "./lib/glb.mjs";
import { compress } from "./lib/compress.mjs";

/** Oncyber's units a metre: the standard avatar reads as about 1.8 m. */
export const UNITS_PER_METRE = 1.9;

// Default tile sizes in metres and the picture each material wears.
export const MATERIALS = {
    floor: { texture: "floor.jpg", tile: 4.2 },
    mud: { texture: "mud.jpg", tile: 4, alpha: "blend" },
    stone: { texture: "stone.jpg", tile: 2.2 },
    slate: { texture: "slate.jpg", tile: 2 },
    corrugated: { texture: "corrugated.jpg", tile: 1.5 },
    cladding: { texture: "cladding.jpg", tile: 1.5 },
    flagstone: { texture: "flagstone.jpg", tile: 2 },
    planks: { texture: "planks.jpg", tile: 1.5 },
    bark: { texture: "bark.jpg", tile: 1 },
    solid: {},
    glow: {},
    glass: { alpha: "blend", opacity: 0.55 },
    fern: { texture: "fern.png", alpha: "mask", doubleSided: true },
    bracken: { texture: "bracken.png", alpha: "mask", doubleSided: true },
    spruce: {
        texture: "spruce.png",
        alpha: "mask",
        doubleSided: true,
        cutoff: 0.4,
    },
    birch: {
        texture: "birch.png",
        alpha: "mask",
        doubleSided: true,
        cutoff: 0.4,
    },
    sapling: { texture: "sapling.png", alpha: "mask", doubleSided: true },
    glen: { texture: "glen.jpg" },
};

async function main() {
    const { values } = parseArgs({
        options: {
            textures: { type: "string", default: "textures" },
            out: { type: "string", default: "out" },
            rays: { type: "string", default: "32" },
            raw: { type: "boolean", default: false },
        },
    });
    const started = Date.now();
    const { builder, stats, spawn } = buildScene();
    for (const part of builder.parts)
        preparePart(part, part.tile ?? MATERIALS[part.material].tile ?? 1);
    const bvh = occluders(builder.parts, builder.shades);
    let vertices = 0;
    const rays = Number(values.rays);
    for (const part of builder.parts) {
        vertices += part.geometry.attributes.position.count;
        if (part.backdrop) continue;
        if (part.material === "glow") {
            // Glowing things are their own colour.
            const c = part.color;
            const n = part.geometry.attributes.position.count;
            const colors = new Float32Array(n * 4);
            for (let i = 0; i < n; i++) colors.set([...c, 1], i * 4);
            part.geometry.setAttribute(
                "color",
                new (await import("three")).BufferAttribute(colors, 4)
            );
            continue;
        }
        lightPart(part, bvh, builder.lamps, { rays });
    }
    console.log(
        `baked ${vertices} vertices, ${builder.parts.length} parts in ${(
            (Date.now() - started) /
            1000
        ).toFixed(1)} s`,
        stats
    );
    const doc = await writeGlb(
        builder,
        MATERIALS,
        values.textures,
        UNITS_PER_METRE
    );
    await mkdir(values.out, { recursive: true });
    // An uncompressed copy for tools/preview.mjs, then the web one.
    await save(doc, `${values.out}/scene.raw.glb`);
    if (!values.raw)
        await save(doc, `${values.out}/scene.glb`, await compress(doc));
    // The engine's yaw 0 looks down -z (three.js cameras).
    const yaw = Math.atan2(
        -(spawn.lookAt[0] - spawn.x),
        -(spawn.lookAt[1] - spawn.z)
    );
    const info = {
        name: "Highland cottage",
        version: 1,
        units: UNITS_PER_METRE,
        spawn: {
            x: spawn.x * UNITS_PER_METRE,
            z: spawn.z * UNITS_PER_METRE,
            yaw,
        },
        background: "#c4c9ca",
        fog: { near: 18 * UNITS_PER_METRE, far: 150 * UNITS_PER_METRE },
        far: 420 * UNITS_PER_METRE,
    };
    await writeFile(
        `${values.out}/scene.json`,
        JSON.stringify(info, null, 2) + "\n"
    );
    console.log(
        `wrote ${values.out}/scene.glb in ${(
            (Date.now() - started) /
            1000
        ).toFixed(1)} s`
    );
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
