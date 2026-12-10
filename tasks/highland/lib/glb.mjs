// Writes the baked scene as one GLB laid out the way Oncyber's room loader
// reads it: `floor` (walkable, collides), `collision` (seen, collides),
// `collision_invisible` (only collides), and everything else only seen.
// One draw per material in each group. Every material is unlit: the light
// is in the vertex colours.
import { readFile } from "node:fs/promises";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from "@gltf-transform/extensions";
import { dedup, prune, weld } from "@gltf-transform/functions";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * @param {{ parts: any[], colliders: any[] }} builder
 * @param {Record<string, any>} materials name -> { texture, alpha, doubleSided }
 * @param {string} textures folder of texture files
 * @param {number} units engine units a metre
 */
export async function writeGlb(builder, materials, textures, units) {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const unlit = doc.createExtension(KHRMaterialsUnlit);
    const made = new Map();
    const material = async (name) => {
        if (made.has(name)) return made.get(name);
        const spec = materials[name];
        const m = doc
            .createMaterial(name)
            .setRoughnessFactor(1)
            .setMetallicFactor(0);
        m.setExtension("KHR_materials_unlit", unlit.createUnlit());
        if (spec.texture) {
            const bytes = await readFile(`${textures}/${spec.texture}`);
            const mime = spec.texture.endsWith(".png")
                ? "image/png"
                : "image/jpeg";
            const tex = doc
                .createTexture(name)
                .setImage(new Uint8Array(bytes))
                .setMimeType(mime);
            m.setBaseColorTexture(tex);
        }
        if (spec.alpha === "mask")
            m.setAlphaMode("MASK").setAlphaCutoff(spec.cutoff ?? 0.45);
        if (spec.alpha === "blend") m.setAlphaMode("BLEND");
        if (spec.opacity != null) m.setBaseColorFactor([1, 1, 1, spec.opacity]);
        m.setDoubleSided(Boolean(spec.doubleSided));
        made.set(name, m);
        return m;
    };

    const groups = new Map(); // "node/material" -> geometries
    for (const part of builder.parts) {
        const node = part.backdrop
            ? "backdrop"
            : part.floor
            ? "floor"
            : part.collide
            ? "collision"
            : "scenery";
        const key = `${node}/${part.material}`;
        if (!groups.has(key)) groups.set(key, []);
        const g = part.geometry.clone();
        for (const name of Object.keys(g.attributes))
            if (!["position", "normal", "uv", "color"].includes(name))
                g.deleteAttribute(name);
        if (!g.attributes.uv) {
            g.setAttribute(
                "uv",
                new THREE.Float32BufferAttribute(
                    new Float32Array(g.attributes.position.count * 2),
                    2
                )
            );
        }
        if (!g.index)
            g.setIndex([...Array(g.attributes.position.count).keys()]);
        g.scale(units, units, units);
        groups.get(key).push(g);
    }

    const nodes = new Map();
    const nodeFor = (name) => {
        if (!nodes.has(name)) nodes.set(name, doc.createNode(name));
        return nodes.get(name);
    };
    const accessor = (array, type) =>
        doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    for (const [key, list] of groups) {
        const [node, name] = key.split("/");
        const g = mergeGeometries(list, false);
        const prim = doc
            .createPrimitive()
            .setMaterial(await material(name))
            .setAttribute(
                "POSITION",
                accessor(new Float32Array(g.attributes.position.array), "VEC3")
            )
            .setAttribute(
                "NORMAL",
                accessor(new Float32Array(g.attributes.normal.array), "VEC3")
            )
            .setAttribute(
                "TEXCOORD_0",
                accessor(new Float32Array(g.attributes.uv.array), "VEC2")
            );
        if (g.attributes.color) {
            // Light as 8-bit colour, plenty for soft light.
            const src = g.attributes.color.array;
            const c = new Uint8Array(src.length);
            for (let i = 0; i < src.length; i++)
                c[i] = Math.round(Math.min(1, Math.max(0, src[i])) * 255);
            prim.setAttribute(
                "COLOR_0",
                accessor(c, "VEC4").setNormalized(true)
            );
        }
        const count = g.attributes.position.count;
        const idx = g.index.array;
        prim.setIndices(
            accessor(
                count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx),
                "SCALAR"
            )
        );
        const mesh = doc.createMesh(key).addPrimitive(prim);
        nodeFor(node).addChild(doc.createNode(key).setMesh(mesh));
    }

    // Collider boxes: one invisible mesh.
    const boxes = builder.colliders.map(({ center, size, yaw }) => {
        const b = new THREE.BoxGeometry(...size.map((s) => s * units));
        b.rotateY(yaw);
        b.translate(...center.map((c) => c * units));
        b.deleteAttribute("uv");
        return b;
    });
    if (boxes.length) {
        const g = mergeGeometries(boxes, false);
        const hidden = doc.createMaterial("hidden");
        const prim = doc
            .createPrimitive()
            .setMaterial(hidden)
            .setAttribute(
                "POSITION",
                accessor(new Float32Array(g.attributes.position.array), "VEC3")
            )
            .setAttribute(
                "NORMAL",
                accessor(new Float32Array(g.attributes.normal.array), "VEC3")
            )
            .setIndices(accessor(new Uint16Array(g.index.array), "SCALAR"));
        nodeFor("collision_invisible").addChild(
            doc
                .createNode("collision_invisible/boxes")
                .setMesh(doc.createMesh("boxes").addPrimitive(prim))
        );
    }

    const scene = doc.createScene("Highland");
    for (const n of [
        "floor",
        "collision",
        "collision_invisible",
        "scenery",
        "backdrop",
    ]) {
        if (nodes.has(n)) scene.addChild(nodes.get(n));
    }
    doc.getRoot().setDefaultScene(scene);
    await doc.transform(weld(), dedup(), prune());
    return doc;
}

export async function save(doc, path, dependencies = {}) {
    const io = new NodeIO()
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies(dependencies);
    await io.write(path, doc);
}
