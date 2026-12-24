/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { Object3D, Vector3 } from "three";
import catalogue from "@3/three/factory/player/vrms.json";
import { avatarStill, characters } from "./AvatarLooks";
import { shirtMasks } from "./AvatarRenderer";
import { makeIdle } from "./idle";

test("every wearable Regular has transparent front and back renders", () => {
    for (const character of Object.values(catalogue)) {
        if (!character.url.startsWith("/models/regulars/")) continue;
        for (const back of [false, true]) {
            const path = avatarStill(character, back);
            const file = readFileSync(join(__dirname, "../../../public", path));
            expect(file.toString("ascii", 8, 16)).toBe("WEBPVP8X");
            // The WebP extended header stores the alpha bit and 24-bit dimensions.
            expect(file[20] & 0x10).toBe(0x10);
            const width = file.readUIntLE(24, 3) + 1;
            const height = file.readUIntLE(27, 3) + 1;
            expect(width / height).toBeCloseTo(0.58);
        }
    }
});

// Check the masks and the motion against the distributed models so that
// a re-export that changes vertex order or the rig can't pass unnoticed.
test.each(characters)(
    "$name has a separate shirt and keeps a foot planted during idle",
    ({ id, url }) => {
        const file = readFileSync(join(__dirname, "../../../public", url));
        const length = file.readUInt32LE(12);
        const gltf = JSON.parse(file.toString("utf8", 20, 20 + length));
        const primitive = gltf.meshes[0].primitives[0];
        const indices = gltf.accessors[primitive.indices];
        const offset =
            (gltf.bufferViews[indices.bufferView].byteOffset || 0) +
            (indices.byteOffset || 0);
        expect(indices.componentType).toBe(5123);
        const triangles = new Uint16Array(
            file.buffer,
            file.byteOffset + 28 + length + offset,
            indices.count
        );
        const [start, end] = shirtMasks[id];
        const shirt = (i: number) => i >= start && i < end;
        expect(triangles.some(shirt)).toBe(true);
        expect(
            triangles.every(
                (value, i) => shirt(value) === shirt(triangles[i - (i % 3)])
            )
        ).toBe(true);

        const model = new Object3D();
        function node(index: number) {
            const { name, translation, rotation, children } = gltf.nodes[index];
            const bone = new Object3D();
            bone.name = name;
            if (translation) bone.position.fromArray(translation);
            if (rotation) bone.quaternion.fromArray(rotation);
            for (const child of children || []) bone.add(node(child));
            return bone;
        }
        for (const root of gltf.scenes[0].nodes) model.add(node(root));
        const animate = makeIdle(model);
        const feet = ["leftFoot", "rightFoot", "leftToes", "rightToes"].map(
            (name) => model.getObjectByName(name)
        );
        const heights = () =>
            feet.map((foot) => foot.getWorldPosition(new Vector3()).y);
        const base = heights();
        for (let i = 0; i < 16; i++) {
            model.rotation.y = (i * Math.PI) / 4;
            animate(i / 4, 0.5);
            const gaps = heights().map((height, index) => height - base[index]);
            expect(Math.min(...gaps)).toBeCloseTo(0, 6);
        }
    }
);
