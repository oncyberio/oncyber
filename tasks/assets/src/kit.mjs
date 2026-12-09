// A modular kit from a spec: pieces (written as code, or any GLB, such as
// one exported by an outside modelling tool), one hotspot material for all
// of them, decals, and a room assembled from the pieces.
//
// Spec (JSON):
//   {
//     "name": "bunker",
//     "material": "worn board-formed concrete with tie holes and chipped edges",
//     "texelsPerMeter": 256,                     // optional
//     "pieces": [
//       { "id": "wall", "box": [4, 3, 0.3], "bevel": 0.02 },
//       { "id": "bench", "parts": [{ "box": [1.6, 0.1, 0.4], "at": [0, 0.45, 0] }, ...] },
//       { "id": "lamp", "glb": "pieces/lamp.glb" },
//       { "id": "panel", "sculta": "panel = box(2, 0.12, 1) | bevel(\"all\", 0.015)" }
//     ],
//     "room": [ { "piece": "wall", "at": [0, 1.5, -4], "turn": 0 }, ... ],
//     "decals": [ { "what": "rusty water leak running down", "on": "walls", "count": 4,
//                   "size": [0.8, 1.6], "anchor": "top" } ]
//   }
// Units are metres, y up. A piece's origin is its centre unless its GLB
// says otherwise; `turn` is degrees about y.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import sharp from "sharp";
import { makeAtlas, makeDecal, finishAtlas } from "./atlas.mjs";
import {
    counts,
    material,
    meshNode,
    newDocument,
    readGlb,
    scene,
    texture,
    writeGlb,
} from "./glb.mjs";
import {
    flatNormals,
    hotspotUvs,
    islands,
    layoutSvg,
    random,
} from "./hotspot.mjs";
import { bounds } from "./mesh.mjs";
import { pieceGeometry } from "./shapes.mjs";

/** Every triangle of a GLB's meshes as one flat list, transforms applied. */
export async function glbTriangles(path) {
    const doc = await readGlb(path);
    const out = [];
    for (const node of doc.getRoot().listNodes()) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const m = node.getWorldMatrix();
        for (const prim of mesh.listPrimitives()) {
            const pos = prim.getAttribute("POSITION");
            const idx = prim.getIndices();
            const n = idx ? idx.getCount() : pos.getCount();
            const v = [0, 0, 0];
            for (let k = 0; k < n; k++) {
                pos.getElement(idx ? idx.getScalar(k) : k, v);
                out.push(
                    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
                    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
                    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]
                );
            }
        }
    }
    return { positions: Float32Array.from(out) };
}

/** Rotates about y by `turn` degrees, then moves by `at`. */
function placed(positions, at = [0, 0, 0], turn = 0) {
    const a = (turn * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const out = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        const z = positions[i + 2];
        out[i] = c * x + s * z + at[0];
        out[i + 1] = positions[i + 1] + at[1];
        out[i + 2] = -s * x + c * z + at[2];
    }
    return out;
}

// The outside modelling tool's command-line package, pinned. It is under
// the GPL, so it only ever runs as its own process: nothing of it is
// bundled or imported here.
export const SCULPT_PACKAGE = "sculta-3d@0.4.6";

/**
 * Runs a piece's script in the outside modelling tool (Z-up script, GLB
 * out in metres, Y-up) and returns the GLB's path.
 */
export async function sculpted(piece, dir) {
    const script = join(dir, `${piece.id}.sculta`);
    const glb = join(dir, `${piece.id}.glb`);
    await writeFile(script, piece.sculta);
    const run = spawnSync(
        "npx",
        [
            "--yes",
            "-p",
            SCULPT_PACKAGE,
            "sculta",
            "eval",
            "--strict",
            "--out",
            glb,
            "--render",
            glb.replace(/\.glb$/, ".png"),
            script,
        ],
        { encoding: "utf8", timeout: 120_000 }
    );
    if (run.status !== 0)
        throw new Error(
            `piece ${piece.id}: the modelling tool said ${(
                run.stderr ||
                run.stdout ||
                ""
            )
                .trim()
                .slice(0, 600)}`
        );
    return glb;
}

/** Pieces with their geometry, hotspot UVs and flat normals. */
export async function buildPieces(
    spec,
    { base = ".", seed = 1, work = tmpdir() } = {}
) {
    const pieces = new Map();
    for (const [i, p] of spec.pieces.entries()) {
        const glb = p.sculta
            ? await sculpted(p, work)
            : p.glb
            ? resolve(base, p.glb)
            : null;
        const geometry = glb ? await glbTriangles(glb) : pieceGeometry(p);
        const { uvs, islands: faces } = hotspotUvs(geometry.positions, {
            seed: seed + i * 101,
            texelsPerMeter: spec.texelsPerMeter ?? 256,
        });
        pieces.set(p.id, {
            id: p.id,
            positions: geometry.positions,
            normals: flatNormals(geometry.positions),
            uvs,
            faces,
        });
    }
    return pieces;
}

const sequential = (n) => Uint32Array.from({ length: n }, (_, i) => i);

/** The room's pieces baked into one mesh (one draw call). */
export function assemble(spec, pieces) {
    const positions = [];
    const uvs = [];
    for (const [k, entry] of (spec.room ?? []).entries()) {
        const piece = pieces.get(entry.piece);
        if (!piece) throw new Error(`room[${k}]: no piece "${entry.piece}"`);
        positions.push(...placed(piece.positions, entry.at, entry.turn));
        uvs.push(...piece.uvs);
    }
    const p = Float32Array.from(positions);
    return {
        positions: p,
        normals: flatNormals(p),
        uvs: Float32Array.from(uvs),
        indices: sequential(p.length / 3),
    };
}

/**
 * Decal quads on the room's surfaces: `on` "walls" (faces looking
 * sideways) or "floor"; `anchor` "top" hangs a decal from the top of its
 * wall (leaks), "bottom" sets it on the floor line (dirt), otherwise
 * anywhere. Each quad floats 4 mm off its face.
 */
export function placeDecals(room, decal, seed) {
    const rnd = random(seed);
    const faces = islands(room.positions).filter((f) =>
        decal.on === "floor" ? f.normal[1] > 0.9 : Math.abs(f.normal[1]) < 0.3
    );
    const centre = bounds(room.positions);
    const mid = centre.min.map((v, k) => (v + centre.max[k]) / 2);
    const quads = [];
    const [dw, dh] = decal.size ?? [1, 1];
    // Only faces that look into the room, big enough to hold the decal.
    const usable = faces
        .map((f) => {
            const pts = f.triangles.flatMap((t) =>
                [0, 1, 2].map((k) => {
                    const i = (t * 3 + k) * 3;
                    return [
                        room.positions[i],
                        room.positions[i + 1],
                        room.positions[i + 2],
                    ];
                })
            );
            const c = [0, 1, 2].map(
                (k) => pts.reduce((s, p) => s + p[k], 0) / pts.length
            );
            const toMid = [mid[0] - c[0], 0, mid[2] - c[2]];
            const inward =
                decal.on === "floor" ||
                f.normal[0] * toMid[0] + f.normal[2] * toMid[2] > 0;
            const area = f.triangles.length;
            return { ...f, pts, centre: c, inward, area };
        })
        .filter((f) => f.inward);
    if (!usable.length) return quads;
    for (let q = 0; q < (decal.count ?? 1); q++) {
        const f = usable[Math.floor(rnd() * usable.length)];
        const n = f.normal;
        let u;
        let v;
        if (decal.on === "floor") {
            const a = rnd() * Math.PI * 2;
            u = [Math.cos(a), 0, Math.sin(a)];
            v = [-Math.sin(a), 0, Math.cos(a)];
        } else {
            v = [0, 1, 0];
            u = [
                v[1] * n[2] - v[2] * n[1],
                v[2] * n[0] - v[0] * n[2],
                v[0] * n[1] - v[1] * n[0],
            ];
        }
        const proj = (p, axis) =>
            p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
        const us = f.pts.map((p) => proj(p, u));
        const vs = f.pts.map((p) => proj(p, v));
        const [u0, u1] = [Math.min(...us), Math.max(...us)];
        const [v0, v1] = [Math.min(...vs), Math.max(...vs)];
        if (u1 - u0 < dw || v1 - v0 < dh) continue;
        const cu = u0 + dw / 2 + rnd() * (u1 - u0 - dw);
        let cv = v0 + dh / 2 + rnd() * (v1 - v0 - dh);
        if (decal.anchor === "top") cv = v1 - dh / 2 - 0.02;
        if (decal.anchor === "bottom") cv = v0 + dh / 2 + 0.02;
        const plane = proj(f.pts[0], n) + 0.004;
        const point = (a, b) =>
            [0, 1, 2].map((k) => u[k] * a + v[k] * b + n[k] * plane);
        const flip = rnd() < 0.5;
        const [ul, ur] = flip ? [1, 0] : [0, 1];
        quads.push({
            corners: [
                point(cu - dw / 2, cv - dh / 2),
                point(cu + dw / 2, cv - dh / 2),
                point(cu + dw / 2, cv + dh / 2),
                point(cu - dw / 2, cv + dh / 2),
            ],
            uv: [
                [ul, 1],
                [ur, 1],
                [ur, 0],
                [ul, 0],
            ],
            normal: n,
        });
    }
    return quads;
}

function quadGeometry(quads) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (const q of quads) {
        const b = positions.length / 3;
        for (let k = 0; k < 4; k++) {
            positions.push(...q.corners[k]);
            normals.push(...q.normal);
            uvs.push(...q.uv[k]);
        }
        indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { positions, normals, uvs, indices };
}

/** Placeholder maps (the layout itself, flat normal, mid roughness) for offline runs. */
export async function placeholderAtlas(out, size = 512) {
    await mkdir(out, { recursive: true });
    const layout = await sharp(
        Buffer.from(layoutSvg(size, Math.max(2, size / 170)))
    )
        .png()
        .toBuffer();
    await writeFile(join(out, "basecolor.png"), layout);
    await writeFile(
        join(out, "normal.png"),
        await sharp({
            create: {
                width: 4,
                height: 4,
                channels: 3,
                background: { r: 128, g: 128, b: 255 },
            },
        })
            .png()
            .toBuffer()
    );
    await writeFile(
        join(out, "orm.png"),
        await sharp({
            create: {
                width: 4,
                height: 4,
                channels: 3,
                background: { r: 255, g: 200, b: 0 },
            },
        })
            .png()
            .toBuffer()
    );
}

/**
 * Runs a kit spec into `out`: atlas maps, decals, kit.glb (every piece in a
 * row, for looking at), room.glb (the room, one mesh, plus its decals),
 * report.json. With `generate: false` no model is called: maps already in
 * `out` are used, or placeholders.
 */
export async function runKit(
    specPath,
    { out, generate = true, seed = 1, resolution = "2K", log = () => {} }
) {
    const spec = JSON.parse(await readFile(specPath, "utf8"));
    const base = dirname(resolve(specPath));
    out = out ?? join(base, spec.name ?? "kit");
    const maps = join(out, "maps");
    await mkdir(maps, { recursive: true });
    const has = (f) => existsSync(join(maps, f));
    if (!has("basecolor.png")) {
        if (generate)
            await makeAtlas({
                material: spec.material,
                out: maps,
                resolution,
                log,
            });
        else await placeholderAtlas(maps);
    } else if (generate && !(has("normal.png") && has("orm.png"))) {
        await finishAtlas({
            out: maps,
            size: 2048,
            baseBytes: await readFile(join(maps, "basecolor.png")),
            resolution,
            log,
        });
    }
    const decalFiles = [];
    for (const [i, d] of (spec.decals ?? []).entries()) {
        const name = `decal-${i}`;
        if (!has(`${name}.png`)) {
            if (!generate) continue;
            await makeDecal({
                what: d.what,
                material: spec.material,
                out: maps,
                name,
                log,
            });
        }
        decalFiles.push({
            decal: d,
            file: join(maps, `${name}.png`),
            index: i,
        });
    }
    const work = join(out, "pieces");
    await mkdir(work, { recursive: true });
    const pieces = await buildPieces(spec, { base, seed, work });
    const doc = newDocument();
    const tex = async (file, mime = "image/png") =>
        texture(doc, file, await readFile(join(maps, file)), mime);
    const kitMaterial = material(doc, spec.name ?? "kit", {
        baseColor: await tex("basecolor.png"),
        normal: await tex("normal.png"),
        orm: await tex("orm.png"),
    });
    // kit.glb: the pieces side by side along x, a metre apart.
    const nodes = [];
    let x = 0;
    for (const piece of pieces.values()) {
        const b = bounds(piece.positions);
        const shift = x - b.min[0];
        const node = meshNode(
            doc,
            piece.id,
            { ...piece, indices: sequential(piece.positions.length / 3) },
            kitMaterial
        ).setTranslation([shift, -b.min[1], 0]);
        nodes.push(node);
        x += b.size[0] + 1;
    }
    scene(doc, nodes, "kit");
    await writeGlb(doc, join(out, "kit.glb"));
    const report = {
        kit: join(out, "kit.glb"),
        pieces: [...pieces.values()].map((p) => ({
            id: p.id,
            triangles: p.positions.length / 9,
            size: bounds(p.positions).size.map((v) => Number(v.toFixed(3))),
            faces: p.faces.length,
            mostStretched: Math.max(
                ...p.faces.map((f) => Math.max(f.stretch, 1 / f.stretch))
            ),
        })),
    };
    if (spec.room?.length) {
        const roomDoc = newDocument();
        const rtex = async (file) =>
            texture(
                roomDoc,
                file,
                await readFile(join(maps, file)),
                "image/png"
            );
        const roomMat = material(roomDoc, spec.name ?? "kit", {
            baseColor: await rtex("basecolor.png"),
            normal: await rtex("normal.png"),
            orm: await rtex("orm.png"),
        });
        const room = assemble(spec, pieces);
        const roomNodes = [meshNode(roomDoc, "room", room, roomMat)];
        for (const { decal, file, index } of decalFiles) {
            const quads = placeDecals(room, decal, seed + 7 * (index + 1));
            if (!quads.length) continue;
            const decalMat = material(
                roomDoc,
                `decal-${index}`,
                { baseColor: await rtex(`decal-${index}.png`) },
                {
                    alpha: true,
                    roughness: 0.9,
                }
            );
            void file;
            roomNodes.push(
                meshNode(
                    roomDoc,
                    `decal-${index}`,
                    quadGeometry(quads),
                    decalMat
                )
            );
        }
        scene(roomDoc, roomNodes, "room");
        await writeGlb(roomDoc, join(out, "room.glb"));
        report.room = {
            glb: join(out, "room.glb"),
            size: bounds(room.positions).size.map((v) => Number(v.toFixed(2))),
            ...counts(roomDoc),
            decals: roomNodes.length - 1,
        };
    }
    await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
    return report;
}
