/**
 * What one look wears, as a mesh of its own cut from the kit's.
 *
 * The kit's mesh holds every part of every choice. Drawn whole for every
 * visitor, most of it folds away in the vertex stage: that is the price of
 * drawing any mix of looks in one draw. This file is what a page draws
 * instead, unless it asks for that one draw: the vertices and triangles of
 * the parts one look wears and nothing else, which is exactly the mesh of
 * that look's own avatar file. A draw of such a mesh spends nothing on what
 * it does not show.
 *
 * Looks that wear the same parts in other colours share one such mesh: the
 * colours are a row of the looks texture, not part of the shape.
 */
import * as THREE from "three/webgpu";

export interface RegularWear {
    /** The kit's vertices to keep, by number, in the kit's own order. */
    vertices: Uint32Array;
    /** The triangles worn, as places in `vertices`. */
    index: Uint16Array | Uint32Array;
}

/**
 * The vertices and triangles of the kit that a look's choices wear.
 *
 * `tags` is the kit's `_part` attribute, four numbers a vertex: its slot
 * and its choice of that slot first. A vertex is worn when the look's
 * choice for the vertex's slot is the vertex's own, the rule the kit's
 * shader folds by, and a triangle when all three of its corners are.
 * `index` is the kit's own; without one, every three vertices in a row are
 * a triangle.
 */
export function regularWear(
    index: ArrayLike<number> | null | undefined,
    tags: ArrayLike<number>,
    choices: readonly number[]
): RegularWear {
    const count = Math.floor(tags.length / 4);
    const corners = index ? index.length : count;
    const corner = index ? (at: number) => index[at] : (at: number) => at;
    const worn = (vertex: number) =>
        vertex >= 0 &&
        vertex < count &&
        choices[tags[vertex * 4]] === tags[vertex * 4 + 1];
    // Where each kept vertex lands, in the kit's order: first marked, then
    // numbered, so the mesh does not depend on the order of the triangles.
    const place = new Int32Array(count);
    let triangles = 0;
    for (let at = 0; at + 2 < corners; at += 3) {
        const a = corner(at);
        const b = corner(at + 1);
        const c = corner(at + 2);
        if (!worn(a) || !worn(b) || !worn(c)) continue;
        place[a] = place[b] = place[c] = 1;
        triangles++;
    }
    let kept = 0;
    for (let vertex = 0; vertex < count; vertex++)
        place[vertex] = place[vertex] ? kept++ : -1;
    const vertices = new Uint32Array(kept);
    for (let vertex = 0; vertex < count; vertex++)
        if (place[vertex] >= 0) vertices[place[vertex]] = vertex;
    const out =
        kept > 65535
            ? new Uint32Array(triangles * 3)
            : new Uint16Array(triangles * 3);
    let filled = 0;
    for (let at = 0; at + 2 < corners; at += 3) {
        const a = corner(at);
        const b = corner(at + 1);
        const c = corner(at + 2);
        if (!worn(a) || !worn(b) || !worn(c)) continue;
        out[filled++] = place[a];
        out[filled++] = place[b];
        out[filled++] = place[c];
    }
    return { vertices, index: out };
}

/** One name for what a look wears: equal for looks that share a mesh. */
export function regularWearKey(choices: readonly number[]): string {
    return choices.join(",");
}

type Numbers = THREE.TypedArray;

/** The kept vertices of one attribute, as numbers of the same kind. */
function gather(
    attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    vertices: Uint32Array
) {
    const interleaved = (attribute as THREE.InterleavedBufferAttribute)
        .isInterleavedBufferAttribute
        ? (attribute as THREE.InterleavedBufferAttribute)
        : undefined;
    const from = (interleaved ? interleaved.data.array : attribute.array) as
        | Numbers
        | number[];
    const stride = interleaved ? interleaved.data.stride : attribute.itemSize;
    const offset = interleaved ? interleaved.offset : 0;
    const size = attribute.itemSize;
    const Kind = from.constructor as new (length: number) => Numbers;
    const to = new Kind(vertices.length * size);
    for (let kept = 0; kept < vertices.length; kept++) {
        const start = vertices[kept] * stride + offset;
        for (let part = 0; part < size; part++)
            to[kept * size + part] = from[start + part];
    }
    const copy = new THREE.BufferAttribute(to, size, attribute.normalized);
    copy.name = attribute.name;
    const kind = (attribute as THREE.BufferAttribute).gpuType;
    if (kind !== undefined) copy.gpuType = kind;
    return copy;
}

/**
 * A mesh of what a look wears, cut from the kit's: every attribute of the
 * kit's vertices that are kept, with the numbers they have in the kit,
 * and the look's own triangles. It shares nothing with the kit's mesh, so
 * whoever draws it owns it and frees it.
 */
export function regularWearGeometry(
    kit: THREE.BufferGeometry,
    choices: readonly number[]
): THREE.BufferGeometry {
    const tags = kit.getAttribute("_part");
    if (!tags || tags.itemSize !== 4)
        throw new Error("The mesh is not the Regulars kit");
    const interleaved = (tags as THREE.InterleavedBufferAttribute)
        .isInterleavedBufferAttribute;
    const wear = regularWear(
        kit.index ? kit.index.array : null,
        interleaved
            ? (gather(
                  tags,
                  Uint32Array.from({ length: tags.count }, (_, i) => i)
              ).array as Numbers)
            : (tags.array as Numbers),
        choices
    );
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(kit.attributes))
        geometry.setAttribute(name, gather(attribute, wear.vertices));
    geometry.setIndex(new THREE.BufferAttribute(wear.index, 1));
    return geometry;
}
