// A modular kit from a spec: pieces (boxes, three.js scripts, or any GLB),
// one hotspot material for all of them, decals, and a room assembled from
// the pieces.
//
// Spec (JSON):
//   {
//     "name": "bunker",
//     "material": "worn board-formed concrete with tie holes and chipped edges",
//                 // or "library:<slug>", a material kept in the library
//     "texelsPerMeter": 256,                     // optional
//     "metalness": 0,                            // optional, 0 to 1
//     "pieces": [
//       { "id": "wall", "box": [4, 3, 0.3], "bevel": 0.02 },
//       { "id": "bench", "parts": [{ "box": [1.6, 0.1, 0.4], "at": [0, 0.45, 0] }, ...] },
//       { "id": "lamp", "glb": "pieces/lamp.glb" },
//       { "id": "vent", "script": "pieces/vent.mjs" }      // see model.mjs
//     ],
//     "room": [ { "piece": "wall", "at": [0, 1.5, -4], "turn": 0 }, ... ],
//     "decals": [ { "what": "rusty water leak running down", "on": "walls", "count": 4,
//                   "size": [0.8, 1.6], "anchor": "top" } ]
//   }
// Units are metres, y up. A piece's origin is its centre unless its GLB
// says otherwise; `turn` is degrees about y.
import { existsSync } from "node:fs";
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
    hotspotUvs,
    islands,
    layoutSvg,
    random,
    shadedNormals,
} from "./hotspot.mjs";
import { libraryRef, useMaterial } from "./library.mjs";
import { bounds } from "./mesh.mjs";
import { scriptGeometry } from "./model.mjs";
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

/**
 * Splits a piece's triangles into the surface that takes the kit's
 * material and its glowing parts, one per colour.
 */
function splitGlow(geometry) {
    const { positions, glow } = geometry;
    const count = positions.length / 9;
    const keep = [];
    const glows = new Map();
    for (let t = 0; t < count; t++) {
        const c = glow ? Array.from(glow.subarray(t * 9, t * 9 + 3)) : null;
        if (!c || !(Math.max(...c) > 0)) {
            keep.push(t);
            continue;
        }
        const key = c.map((v) => v.toFixed(3)).join(",");
        if (!glows.has(key)) glows.set(key, { color: c, triangles: [] });
        glows.get(key).triangles.push(t);
    }
    const take = (array, size, triangles) => {
        if (!array) return null;
        const out = new Float32Array(triangles.length * 3 * size);
        triangles.forEach((t, n) =>
            out.set(
                array.subarray(t * 3 * size, (t + 1) * 3 * size),
                n * 3 * size
            )
        );
        return out;
    };
    const part = (triangles) => ({
        positions: take(positions, 3, triangles),
        smooth: take(geometry.smooth, 1, triangles),
        sourceUvs: take(geometry.sourceUvs, 2, triangles),
    });
    return {
        surface: part(keep),
        glows: [...glows.values()].map((g) => ({
            color: g.color,
            ...part(g.triangles),
        })),
    };
}

/** Pieces with their geometry, hotspot UVs and normals, and glowing parts. */
export async function buildPieces(spec, { base = ".", seed = 1 } = {}) {
    const pieces = new Map();
    for (const [i, p] of spec.pieces.entries()) {
        const geometry = p.script
            ? await scriptGeometry(resolve(base, p.script))
            : p.glb
            ? await glbTriangles(resolve(base, p.glb))
            : pieceGeometry(p);
        const { surface, glows } = splitGlow(geometry);
        const { uvs, islands: faces } = hotspotUvs(surface.positions, {
            seed: seed + i * 101,
            texelsPerMeter: spec.texelsPerMeter ?? 256,
            smooth: surface.smooth,
            sourceUvs: surface.sourceUvs,
        });
        pieces.set(p.id, {
            id: p.id,
            positions: surface.positions,
            normals: shadedNormals(surface.positions, surface.smooth),
            uvs,
            faces,
            glows: glows.map((g) => ({
                color: g.color,
                positions: g.positions,
                normals: shadedNormals(g.positions, g.smooth),
            })),
        });
    }
    return pieces;
}

const sequential = (n) => Uint32Array.from({ length: n }, (_, i) => i);

/**
 * The room's pieces baked into one mesh (one draw call), and their glowing
 * parts gathered by colour.
 */
export function assemble(spec, pieces) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const glows = new Map();
    for (const [k, entry] of (spec.room ?? []).entries()) {
        const piece = pieces.get(entry.piece);
        if (!piece) throw new Error(`room[${k}]: no piece "${entry.piece}"`);
        positions.push(...placed(piece.positions, entry.at, entry.turn));
        normals.push(...placed(piece.normals, [0, 0, 0], entry.turn));
        uvs.push(...piece.uvs);
        for (const g of piece.glows ?? []) {
            const key = g.color.map((v) => v.toFixed(3)).join(",");
            if (!glows.has(key))
                glows.set(key, { color: g.color, positions: [], normals: [] });
            const into = glows.get(key);
            into.positions.push(...placed(g.positions, entry.at, entry.turn));
            into.normals.push(...placed(g.normals, [0, 0, 0], entry.turn));
        }
    }
    const p = Float32Array.from(positions);
    return {
        positions: p,
        normals: Float32Array.from(normals),
        uvs: Float32Array.from(uvs),
        indices: sequential(p.length / 3),
        glows: [...glows.values()],
    };
}

/** Mesh nodes for glowing parts, one material per colour. */
function glowNodes(doc, name, glows, materials) {
    return glows.map((g, n) => {
        const key = g.color.map((v) => v.toFixed(3)).join(",");
        if (!materials.has(key))
            materials.set(
                key,
                material(
                    doc,
                    `glow-${materials.size}`,
                    {},
                    { color: [0, 0, 0, 1], emissive: g.color, roughness: 0.4 }
                )
            );
        return meshNode(
            doc,
            `${name}-glow${n ? `-${n}` : ""}`,
            {
                positions: g.positions,
                normals: g.normals,
                indices: sequential(g.positions.length / 3),
            },
            materials.get(key)
        );
    });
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
    {
        out,
        generate = true,
        seed = 1,
        resolution = "2K",
        library,
        log = () => {},
    }
) {
    const spec = JSON.parse(await readFile(specPath, "utf8"));
    const base = dirname(resolve(specPath));
    out = out ?? join(base, spec.name ?? "kit");
    const maps = join(out, "maps");
    await mkdir(maps, { recursive: true });
    const has = (f) => existsSync(join(maps, f));
    // A material from the library: its maps as they are, nothing generated.
    const kept = libraryRef(spec.material);
    if (kept) {
        const entry = await useMaterial(kept, maps, library);
        log(`material: ${entry.name}, from the library`);
        spec.texelsPerMeter ??= entry.texelsPerMeter;
        spec.material = entry.description || entry.name;
    }
    if (!has("basecolor.png")) {
        if (generate)
            await makeAtlas({
                material: spec.material,
                out: maps,
                resolution,
                metalness: spec.metalness ?? 0,
                log,
            });
        else await placeholderAtlas(maps);
    } else if (generate && !(has("normal.png") && has("orm.png"))) {
        await finishAtlas({
            out: maps,
            size: 2048,
            baseBytes: await readFile(join(maps, "basecolor.png")),
            resolution,
            metalness: spec.metalness ?? 0,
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
    const pieces = await buildPieces(spec, { base, seed });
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
    const glowMats = new Map();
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
        for (const glow of glowNodes(doc, piece.id, piece.glows, glowMats))
            nodes.push(glow.setTranslation([shift, -b.min[1], 0]));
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
        const roomNodes = [
            meshNode(roomDoc, "room", room, roomMat),
            ...glowNodes(roomDoc, "room", room.glows, new Map()),
        ];
        const before = roomNodes.length;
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
            decals: roomNodes.length - before,
        };
    }
    await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
    return report;
}
