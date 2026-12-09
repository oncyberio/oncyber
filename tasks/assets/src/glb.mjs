// Writing what the pipeline makes as binary glTF (.glb), with
// glTF-Transform: meshes, PBR materials with their maps, decals, and the
// shrink steps (weld, simplify, texture size) every asset goes through.
import { Document, NodeIO } from "@gltf-transform/core";
import {
    ALL_EXTENSIONS,
    KHRMaterialsEmissiveStrength,
    KHRMaterialsUnlit,
} from "@gltf-transform/extensions";
import { prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

export function newDocument() {
    const doc = new Document();
    doc.createBuffer();
    return doc;
}

/** A texture from encoded image bytes (PNG, JPEG or WebP). */
export function texture(doc, name, bytes, mimeType) {
    return doc
        .createTexture(name)
        .setImage(new Uint8Array(bytes))
        .setMimeType(mimeType);
}

/**
 * A PBR material. `maps` may hold baseColor, normal, orm (occlusion in R,
 * roughness in G, metalness in B, glTF's packing), each a Texture.
 * `maps.emissive` is light the surface already holds. `options.emissive`
 * [r, g, b] makes it glow (above 1 is brighter).
 */
export function material(doc, name, maps = {}, options = {}) {
    const m = doc
        .createMaterial(name)
        .setBaseColorFactor(options.color ?? [1, 1, 1, 1])
        .setRoughnessFactor(options.roughness ?? 1)
        // With a packed map, metalness comes from its blue channel: the
        // factor multiplies it, so it must be 1 there.
        .setMetallicFactor(options.metalness ?? (maps.orm ? 1 : 0))
        .setDoubleSided(Boolean(options.doubleSided));
    if (maps.baseColor) m.setBaseColorTexture(maps.baseColor);
    if (maps.normal) m.setNormalTexture(maps.normal);
    // Light the surface already carries (a picture of it, lit).
    if (maps.emissive)
        m.setEmissiveTexture(maps.emissive).setEmissiveFactor([1, 1, 1]);
    if (maps.orm) {
        m.setOcclusionTexture(maps.orm);
        m.setMetallicRoughnessTexture(maps.orm);
    }
    if (options.alpha) m.setAlphaMode("BLEND");
    if (options.emissive) {
        // Colour up to 1, anything brighter as strength.
        const peak = Math.max(...options.emissive, 1e-6);
        const strength = Math.max(1, peak);
        m.setEmissiveFactor(options.emissive.map((c) => c / strength));
        if (strength > 1) {
            const ext = doc.createExtension(KHRMaterialsEmissiveStrength);
            m.setExtension(
                "KHR_materials_emissive_strength",
                ext.createEmissiveStrength().setEmissiveStrength(strength)
            );
        }
    }
    if (options.unlit) {
        const unlit = doc.createExtension(KHRMaterialsUnlit);
        m.setExtension("KHR_materials_unlit", unlit.createUnlit());
    }
    return m;
}

/** A mesh node from flat arrays (positions, normals, uvs, indices). */
export function meshNode(doc, name, geometry, mat) {
    const buffer = doc.getRoot().listBuffers()[0];
    const prim = doc.createPrimitive().setMaterial(mat);
    prim.setAttribute(
        "POSITION",
        doc
            .createAccessor()
            .setType("VEC3")
            .setArray(Float32Array.from(geometry.positions))
            .setBuffer(buffer)
    );
    if (geometry.normals)
        prim.setAttribute(
            "NORMAL",
            doc
                .createAccessor()
                .setType("VEC3")
                .setArray(Float32Array.from(geometry.normals))
                .setBuffer(buffer)
        );
    if (geometry.uvs)
        prim.setAttribute(
            "TEXCOORD_0",
            doc
                .createAccessor()
                .setType("VEC2")
                .setArray(Float32Array.from(geometry.uvs))
                .setBuffer(buffer)
        );
    const count = geometry.positions.length / 3;
    prim.setIndices(
        doc
            .createAccessor()
            .setType("SCALAR")
            .setArray(
                count > 65535
                    ? Uint32Array.from(geometry.indices)
                    : Uint16Array.from(geometry.indices)
            )
            .setBuffer(buffer)
    );
    const mesh = doc.createMesh(name).addPrimitive(prim);
    return doc.createNode(name).setMesh(mesh);
}

export function scene(doc, nodes, name = "Scene") {
    const s = doc.createScene(name);
    for (const n of nodes) s.addChild(n);
    doc.getRoot().setDefaultScene(s);
    return s;
}

/**
 * Welds and simplifies every mesh. `ratio` is the share of triangles to
 * keep at most; `error` the largest allowed shape error, as a share of the
 * mesh's size (0.002 keeps a 5 m room within 1 cm).
 */
export async function shrinkMeshes(doc, { ratio = 0.25, error = 0.002 } = {}) {
    await MeshoptSimplifier.ready;
    await doc.transform(
        weld(),
        simplify({ simplifier: MeshoptSimplifier, ratio, error }),
        prune()
    );
}

export function io() {
    return new NodeIO().registerExtensions(ALL_EXTENSIONS);
}

export async function writeGlb(doc, path) {
    await io().write(path, doc);
}

export async function readGlb(path) {
    return io().read(path);
}

/** Triangles and vertices in a document, for reports. */
export function counts(doc) {
    let triangles = 0;
    let vertices = 0;
    for (const mesh of doc.getRoot().listMeshes()) {
        for (const prim of mesh.listPrimitives()) {
            const idx = prim.getIndices();
            const pos = prim.getAttribute("POSITION");
            vertices += pos ? pos.getCount() : 0;
            triangles += (idx ? idx.getCount() : pos.getCount()) / 3;
        }
    }
    return { triangles, vertices };
}
