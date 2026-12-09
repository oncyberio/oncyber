// A library of finished materials, kept so a later kit can reuse one
// instead of generating it again. One folder per material:
//
//   <library>/<slug>/material.json   what it is and how it was made
//   <library>/<slug>/basecolor.webp  the hotspot atlas (see hotspot.mjs)
//   <library>/<slug>/normal.webp     tangent-space normals, y up
//   <library>/<slug>/orm.webp        occlusion, roughness, metalness
//   <library>/<slug>/preview.jpg     a ball and a block wearing it
//   <library>/index.json             every material, for looking one up
//
// The library is a plain folder, so it can be a repository of its own.
// Where it is: `--library <dir>`, or ASSETS_LIBRARY, or `library/` here.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { LAYOUT } from "./hotspot.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MAPS = ["basecolor", "normal", "orm"];

export function libraryDir(given) {
    return resolve(
        given ?? process.env.ASSETS_LIBRARY ?? join(HERE, "..", "library")
    );
}

export const slugOf = (name) =>
    name
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

/** A spec's `material` that names a library entry ("library:<slug>"), or null. */
export const libraryRef = (material) =>
    typeof material === "string" && material.startsWith("library:")
        ? material.slice("library:".length).trim()
        : null;

async function readEntry(library, slug) {
    const file = join(library, slug, "material.json");
    if (!existsSync(file)) return null;
    return JSON.parse(await readFile(file, "utf8"));
}

/** Every material in the library, by name. */
export async function listMaterials(library) {
    library = libraryDir(library);
    if (!existsSync(library)) return [];
    const out = [];
    for (const entry of await readdir(library, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const material = await readEntry(library, entry.name);
        if (material) out.push(material);
    }
    return out.sort((a, b) => a.slug.localeCompare(b.slug));
}

async function writeIndex(library) {
    const materials = await listMaterials(library);
    await writeFile(
        join(library, "index.json"),
        JSON.stringify(
            materials.map(({ slug, name, description, tags, metalness }) => ({
                slug,
                name,
                description,
                tags,
                metalness,
            })),
            null,
            4
        ) + "\n"
    );
    return materials;
}

/** A ball and a block wearing the maps in `maps`, as a picture. */
async function swatch(maps, out, { metalness, texelsPerMeter }) {
    // Loaded here so that listing and reusing need no browser.
    const { runKit } = await import("./kit.mjs");
    const { preview } = await import("./preview.mjs");
    const work = await mkdtemp(join(tmpdir(), "swatch-"));
    await mkdir(join(work, "kit", "maps"), { recursive: true });
    for (const map of MAPS)
        await writeFile(
            join(work, "kit", "maps", `${map}.png`),
            await readFile(join(maps, `${map}.png`))
        );
    await writeFile(
        join(work, "swatch.mjs"),
        `export default ({ ball, box, join, at }) =>
    join(at(ball(0.3, 48), [-0.36, 0.3, 0]), at(box([0.5, 0.5, 0.5], { bevel: 0.02 }), [0.36, 0.25, 0], 30));\n`
    );
    await writeFile(
        join(work, "swatch.json"),
        JSON.stringify({
            name: "swatch",
            material: "swatch",
            metalness,
            texelsPerMeter,
            pieces: [{ id: "swatch", script: "swatch.mjs" }],
        })
    );
    const report = await runKit(join(work, "swatch.json"), {
        out: join(work, "kit"),
        generate: false,
    });
    const sheet = join(work, "sheet.jpg");
    await preview(report.kit, sheet, {
        mode: "object",
        views: [
            {
                label: "",
                // The kit file sets its piece down with its left edge
                // on x = 0: the pair is centred near x = 0.68.
                from: [1.1, 0.8, 2.1],
                to: [0.68, 0.27, 0],
                fov: 35,
            },
        ],
    });
    await sharp(sheet)
        .extract({ left: 0, top: 0, width: 960, height: 640 })
        .jpeg({ quality: 88 })
        .toFile(out);
}

/**
 * Saves the maps in `maps` (basecolor.png, normal.png, orm.png: a kit's
 * `maps/` folder) into the library under `name`. `description` is the
 * material in words (what it was generated from). Returns its entry.
 */
export async function saveMaterial({
    maps,
    name,
    description = "",
    texelsPerMeter = 256,
    metalness = 0,
    tags = [],
    models = undefined,
    library,
    withPreview = true,
}) {
    if (!name) throw new Error("a material needs a name");
    library = libraryDir(library);
    const slug = slugOf(name);
    const dir = join(library, slug);
    for (const map of MAPS)
        if (!existsSync(join(maps, `${map}.png`)))
            throw new Error(`${maps} has no ${map}.png`);
    await mkdir(dir, { recursive: true });
    const base = sharp(await readFile(join(maps, "basecolor.png")));
    const { width } = await base.metadata();
    await base
        .clone()
        .webp({ quality: 92, smartSubsample: true })
        .toFile(join(dir, "basecolor.webp"));
    // Data maps keep their channels apart: near-lossless, no chroma
    // subsampling.
    for (const map of ["normal", "orm"])
        await sharp(await readFile(join(maps, `${map}.png`)))
            .resize(width, width, { fit: "fill" })
            .webp({ nearLossless: true, quality: 60 })
            .toFile(join(dir, `${map}.webp`));
    if (withPreview)
        await swatch(maps, join(dir, "preview.jpg"), {
            metalness,
            texelsPerMeter,
        });
    const previous = await readEntry(library, slug);
    const entry = {
        slug,
        name,
        description,
        tags,
        kind: "hotspot-atlas",
        layout: { rectangles: LAYOUT.length, grid: 8 },
        size: width,
        texelsPerMeter,
        metalness,
        models,
        made: previous?.made ?? new Date().toISOString().slice(0, 10),
        files: {
            baseColor: "basecolor.webp",
            normal: "normal.webp",
            orm: "orm.webp",
            preview: withPreview ? "preview.jpg" : undefined,
        },
    };
    await writeFile(
        join(dir, "material.json"),
        JSON.stringify(entry, null, 4) + "\n"
    );
    await writeIndex(library);
    return entry;
}

/**
 * Puts a library material's maps into `maps` as the PNGs a kit reads.
 * Returns its entry (texelsPerMeter, metalness).
 */
export async function useMaterial(slug, maps, library) {
    library = libraryDir(library);
    const entry = await readEntry(library, slug);
    if (!entry) {
        const known = (await listMaterials(library)).map((m) => m.slug);
        throw new Error(
            `no material "${slug}" in ${library}` +
                (known.length ? ` (there: ${known.join(", ")})` : "")
        );
    }
    await mkdir(maps, { recursive: true });
    for (const map of MAPS)
        await sharp(await readFile(join(library, slug, `${map}.webp`)))
            .png()
            .toFile(join(maps, `${map}.png`));
    return entry;
}
