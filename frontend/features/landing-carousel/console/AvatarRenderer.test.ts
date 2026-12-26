/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import {
    BufferAttribute,
    BufferGeometry,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    SkinnedMesh,
    Vector3,
} from "three";
import { fitBuilderCap } from "./BuilderCap";
import catalogue from "@3/three/factory/player/vrms.json";
import { avatarStill, characters } from "./AvatarLooks";
import { shirtMasks } from "./AvatarRenderer";
import { makeIdle } from "./idle";
import stride from "./walk.json";
import { bindGamePose } from "./gamePose";

test("profile VRMs mirror the jump into their own coordinates and resume their mixer pose", () => {
    const hand = new Object3D();
    hand.rotation.z = 0.3;
    const original = hand.quaternion.clone();
    const find = (name: string) => (name === "rightHand" ? hand : null);
    const legacy = bindGamePose(find);
    legacy.blend(1);
    const goal = hand.quaternion.clone();
    legacy.restore();
    expect(hand.quaternion.equals(original)).toBe(true);
    const modern = bindGamePose(find, false);
    modern.blend(1);
    expect(hand.quaternion.toArray()).toEqual([
        -goal.x,
        goal.y,
        -goal.z,
        goal.w,
    ]);
    modern.restore();
    expect(hand.quaternion.equals(original)).toBe(true);
});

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

// A bundled model as the stage gets it: its bones at rest and its points.
function read(url: string) {
    const file = readFileSync(join(__dirname, "../../../public", url));
    const length = file.readUInt32LE(12);
    const gltf = JSON.parse(file.toString("utf8", 20, 20 + length));
    const primitive = gltf.meshes[0].primitives[0];
    const start = (accessor: any) =>
        file.byteOffset +
        28 +
        length +
        (gltf.bufferViews[accessor.bufferView].byteOffset || 0) +
        (accessor.byteOffset || 0);
    const indices = gltf.accessors[primitive.indices];
    expect(indices.componentType).toBe(5123);
    const triangles = new Uint16Array(
        file.buffer,
        start(indices),
        indices.count
    );
    const accessor = gltf.accessors[primitive.attributes.POSITION];
    const positions = new Float32Array(
        file.buffer,
        start(accessor),
        accessor.count * 3
    );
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
    const body = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
    body.geometry.setAttribute(
        "position",
        new BufferAttribute(positions.slice(), 3)
    );
    return { model, body, positions, triangles };
}
const worldPosition = (node: Object3D) => node.getWorldPosition(new Vector3());

// Check the masks and the motion against the distributed models so that
// a re-export that changes vertex order or the rig can't pass unnoticed.
test.each(characters)(
    "$name has a separate shirt and keeps a foot planted during idle",
    ({ id, url }) => {
        const { model, body, positions, triangles } = read(url);
        const [start, end] = shirtMasks[id];
        const shirt = (i: number) => i >= start && i < end;
        expect(triangles.some(shirt)).toBe(true);
        expect(
            triangles.every(
                (value, i) => shirt(value) === shirt(triangles[i - (i % 3)])
            )
        ).toBe(true);

        const animate = makeIdle(model);
        const feet = ["leftFoot", "rightFoot", "leftToes", "rightToes"].map(
            (name) => model.getObjectByName(name)
        );
        const heights = () => feet.map((foot) => worldPosition(foot).y);
        const base = heights();
        animate(0, 0, 1);
        expect(
            Math.min(...heights().map((y, i) => y - base[i]))
        ).toBeGreaterThan(0.15);
        for (let i = 0; i < 16; i++) {
            model.rotation.y = (i * Math.PI) / 4;
            animate(i / 4, 0.5);
            const gaps = heights().map((height, index) => height - base[index]);
            expect(Math.min(...gaps)).toBeCloseTo(0, 6);
        }

        // A full WALK stride uses both feet in turn and preserves the
        // lobby clip's rise and fall. Idle can take over on any frame.
        const hips = model.getObjectByName("hips");
        const travel: number[] = [];
        const steps: number[] = [];
        for (let i = 0; i < 31; i++) {
            animate(i / 30, 0, 0, 1, i / 30, stride);
            travel.push(hips.position.y);
            const [left, right] = heights();
            steps.push(left - right);
        }
        expect(Math.max(...travel) - Math.min(...travel)).toBeGreaterThan(
            0.052
        );
        expect(Math.max(...steps)).toBeGreaterThan(0.08);
        expect(Math.min(...steps)).toBeLessThan(-0.08);
        animate(0, 0);
        expect(
            Math.min(...heights().map((height, index) => height - base[index]))
        ).toBeCloseTo(0, 6);

        const cap = new Mesh(new BufferGeometry(), new MeshBasicMaterial());
        const pose = fitBuilderCap(model, body, id, cap);
        const wrist = model.getObjectByName("leftHand");
        const handAt = (phase: number) => {
            animate(1, 0);
            pose(phase);
            return worldPosition(wrist);
        };
        const idle = handAt(0);
        const lift = handAt(0.54);
        expect(lift.y).toBeGreaterThan(idle.y + 0.7);
        expect(lift.distanceTo(worldPosition(cap))).toBeLessThan(0.5);
        expect(handAt(1).distanceTo(idle)).toBeLessThan(0.001);
        expect(cap.visible).toBe(true);
        expect(cap.parent).toBe(model.getObjectByName("head"));
        expect(handAt(0.54).distanceTo(lift)).toBeLessThan(0.001);
        handAt(0);
        expect(cap.visible).toBe(false);
        expect(body.geometry.attributes.position.array).toEqual(positions);
    }
);

// The basketball players (tasks/regulars/players.mjs) are taller than the
// picker's Regulars, each with a head of its own.
test.each(["zenith", "reed", "onyx", "rex", "bramble"])(
    "%s keeps its face when it puts the cap on",
    (name) => {
        const { url, id } = catalogue[`regulars-${name}`];
        const { model, body, positions } = read(url);
        const joint = worldPosition(model.getObjectByName("head")).y;
        const animate = makeIdle(model);
        const cap = new Mesh(new BufferGeometry(), new MeshBasicMaterial());
        const pose = fitBuilderCap(model, body, id, cap);
        animate(1, 0);
        pose(1);
        const worn = body.geometry.attributes.position.array;
        const [band, top] = [cap.position.y, cap.position.y + cap.scale.y];
        expect(band).toBeGreaterThan(0.15);
        for (let i = 1; i < positions.length; i += 3) {
            const [was, is] = [positions[i] - joint, worn[i] - joint];
            // Up to the band nothing moves, and nothing comes out above.
            if (was < band - 0.01) expect(is).toBeCloseTo(was, 6);
            expect(is).toBeLessThan(top);
        }
        animate(1, 0);
        pose(0);
        expect(worn).toEqual(positions);
    }
);
