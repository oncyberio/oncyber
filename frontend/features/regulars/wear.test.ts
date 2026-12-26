/** @jest-environment node */
import * as THREE from "three/webgpu";
import { readGlb } from "./avatarFiles.jest";
import { regularChoices, regularParts, type RegularsKit } from "./kit";
import { isRegularFigure, REGULAR_FILES } from "./recipes";
import { regularWear, regularWearGeometry, regularWearKey } from "./wear";

const file = readGlb("kit.glb");
const primitive = file.json.meshes[0].primitives[0];
const kit: RegularsKit = primitive.extras.regulars;
const shape = {
    position: file.array(primitive.attributes.POSITION),
    normal: file.array(primitive.attributes.NORMAL),
    sheet: file.array(primitive.attributes.TEXCOORD_0),
    joints: file.array(primitive.attributes.JOINTS_0),
    weights: file.array(primitive.attributes.WEIGHTS_0),
    part: file.array(primitive.attributes._PART),
    indices: file.array(primitive.indices),
};

/** The kit's mesh as the loader hands it over. */
function kitGeometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(shape.position, 3)
    );
    geometry.setAttribute("uv", new THREE.BufferAttribute(shape.sheet, 2));
    geometry.setAttribute(
        "skinIndex",
        new THREE.BufferAttribute(shape.joints, 4)
    );
    geometry.setAttribute(
        "skinWeight",
        new THREE.BufferAttribute(shape.weights, 4, true)
    );
    geometry.setAttribute("_part", new THREE.BufferAttribute(shape.part, 4));
    geometry.setIndex(new THREE.BufferAttribute(shape.indices, 1));
    return geometry;
}

test("a look's mesh is the triangles whose corners it wears, in the kit's order", () => {
    // Two triangles of the body, one of head 0, one of head 1, and one
    // that (wrongly) joins the body to head 1.
    const tag = (slot: number, choice: number) => [slot, choice, 0, 0];
    const tags = [
        ...tag(0, 0),
        ...tag(0, 0),
        ...tag(0, 0),
        ...tag(0, 0),
        ...tag(1, 0),
        ...tag(1, 0),
        ...tag(1, 0),
        ...tag(1, 1),
        ...tag(1, 1),
        ...tag(1, 1),
        // Worn, but no triangle uses it.
        ...tag(0, 0),
    ];
    const index = [7, 8, 9, 2, 1, 3, 4, 5, 6, 0, 1, 2, 0, 1, 7];
    const first = regularWear(index, tags, [0, 0]);
    expect([...first.vertices]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([...first.index]).toEqual([2, 1, 3, 4, 5, 6, 0, 1, 2]);
    expect(first.index).toBeInstanceOf(Uint16Array);
    const second = regularWear(index, tags, [0, 1]);
    expect([...second.vertices]).toEqual([0, 1, 2, 3, 7, 8, 9]);
    // The joined triangle is worn whole by this look, and so is kept.
    expect([...second.index]).toEqual([4, 5, 6, 2, 1, 3, 0, 1, 2, 0, 1, 4]);
    // A slot the look leaves empty, or does not name, wears nothing.
    expect(regularWear(index, tags, [255, 1]).vertices).toHaveLength(3);
    expect(regularWear(index, tags, []).index).toHaveLength(0);
    // Without an index every three vertices in a row are a triangle.
    const plain = regularWear(null, tags, [0, 0]);
    expect([...plain.vertices]).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...plain.index]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(regularWear(null, tags, [0, 1]).index).toHaveLength(3);
    // A corner past the end of the mesh is worn by nobody.
    expect(regularWear([0, 1, 99], tags, [0, 0]).index).toHaveLength(0);
});

test("every look's mesh from the kit is its worn parts, one after another", () => {
    const keys = new Set<string>();
    let triangles = 0;
    for (const look of Object.values(REGULAR_FILES)) {
        const choices = regularChoices(look, kit);
        const parts = regularParts(choices, kit);
        const wear = regularWear(shape.indices, shape.part, choices);
        keys.add(regularWearKey(choices));
        triangles += wear.index.length / 3;
        // Exactly the triangles of what is worn, in the kit's order...
        const wanted: number[] = [];
        let before = 0;
        const used = new Set<number>();
        for (const part of parts) {
            for (let k = 0; k < part.indices[1]; k++) {
                const corner = shape.indices[part.indices[0] + k];
                used.add(corner);
                wanted.push(corner);
            }
            before += part.vertices[1];
        }
        expect(wear.index).toHaveLength(wanted.length);
        expect(
            wanted.every(
                (corner, at) => wear.vertices[wear.index[at]] === corner
            )
        ).toBe(true);
        // ...over the vertices those triangles use, and no others.
        expect(wear.vertices).toHaveLength(used.size);
        expect(used.size).toBeLessThanOrEqual(before);
        expect(wear.vertices.every((vertex) => used.has(vertex))).toBe(true);
        expect(
            wear.vertices.every(
                (vertex, at) => !at || vertex > wear.vertices[at - 1]
            )
        ).toBe(true);
        // A person or Pip: about a sixth of the kit's 29,821 triangles.
        expect(wear.index.length / 3).toBeGreaterThan(4000);
        expect(wear.index.length / 3).toBeLessThan(5500);
    }
    // No two of the fourteen wear the same parts.
    expect(keys.size).toBe(Object.keys(REGULAR_FILES).length);
    expect(triangles).toBeLessThan(shape.indices.length);
});

test("a look's mesh is its avatar file's own, number for number", () => {
    const whole = kitGeometry();
    const problems: string[] = [];
    for (const [name, look] of Object.entries(REGULAR_FILES)) {
        if (isRegularFigure(look)) continue;
        const avatar = readGlb(`${name}.vrm`);
        const own = avatar.json.meshes[0].primitives[0];
        const mesh = regularWearGeometry(whole, regularChoices(look, kit));
        const same = (
            attribute: string,
            accessor: number,
            normalized = false
        ) => {
            const mine = mesh.getAttribute(attribute) as THREE.BufferAttribute;
            const theirs = avatar.array(accessor);
            return (
                mine.normalized === normalized &&
                mine.array.constructor === theirs.constructor &&
                mine.array.length === theirs.length &&
                (mine.array as Uint8Array).every(
                    (value, at) => value === theirs[at]
                )
            );
        };
        const index = avatar.array(own.indices);
        if (
            !same("position", own.attributes.POSITION) ||
            !same("uv", own.attributes.TEXCOORD_0) ||
            !same("skinIndex", own.attributes.JOINTS_0) ||
            !same("skinWeight", own.attributes.WEIGHTS_0, true) ||
            mesh.index.array.length !== index.length ||
            !(mesh.index.array as Uint16Array).every(
                (value, at) => value === index[at]
            )
        )
            problems.push(name);
        // What each vertex is dyed with comes along, as the kit tags it.
        const tags = mesh.getAttribute("_part");
        expect(tags.array).toBeInstanceOf(Uint8Array);
        expect(tags.count).toBe(mesh.getAttribute("position").count);
    }
    expect(problems).toEqual([]);
    // The kit's own mesh is left as it was.
    expect(whole.getAttribute("position").count).toBe(
        shape.position.length / 3
    );
    expect(whole.index.count).toBe(shape.indices.length);
});

test("a mesh read from an interleaved buffer is cut the same way", () => {
    const whole = kitGeometry();
    const count = shape.position.length / 3;
    // Position and the part tags woven into one buffer of bytes' worth of
    // floats: stride 7, the tags at 3.
    const woven = new Float32Array(count * 7);
    for (let vertex = 0; vertex < count; vertex++) {
        woven.set(
            shape.position.subarray(vertex * 3, vertex * 3 + 3),
            vertex * 7
        );
        woven.set(
            shape.part.subarray(vertex * 4, vertex * 4 + 4),
            vertex * 7 + 3
        );
    }
    const buffer = new THREE.InterleavedBuffer(woven, 7);
    const mixed = new THREE.BufferGeometry();
    mixed.setAttribute(
        "position",
        new THREE.InterleavedBufferAttribute(buffer, 3, 0)
    );
    mixed.setAttribute(
        "_part",
        new THREE.InterleavedBufferAttribute(buffer, 4, 3)
    );
    mixed.setIndex(whole.index);
    const choices = regularChoices(REGULAR_FILES.summer, kit);
    const plain = regularWearGeometry(whole, choices);
    const cut = regularWearGeometry(mixed, choices);
    expect([...cut.index.array]).toEqual([...plain.index.array]);
    expect([...cut.getAttribute("position").array]).toEqual([
        ...plain.getAttribute("position").array,
    ]);
    expect(
        (cut.getAttribute("position") as THREE.InterleavedBufferAttribute)
            .isInterleavedBufferAttribute
    ).toBeFalsy();
    // Anything that is not the kit is refused.
    expect(() =>
        regularWearGeometry(new THREE.BoxGeometry(1, 1, 1), choices)
    ).toThrow("not the Regulars kit");
});
