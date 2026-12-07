import { keepUsed, writeVrm } from "./vrm";
import type { VrmInput } from "./vrm";

function read(bytes: Uint8Array) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const jsonLength = view.getUint32(12, true);
    const json = JSON.parse(
        new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))
    );
    const binAt = 20 + jsonLength + 8;
    return { view, json, jsonLength, bin: bytes.subarray(binAt) };
}

function input(): VrmInput {
    return {
        joints: [
            { name: "root", parent: -1, at: [0, 1, 0], humanoid: "hips" },
            { name: "top", parent: 0, at: [0, 1.5, 0.1], humanoid: "head" },
        ],
        meshes: [
            {
                name: "Body",
                position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
                normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
                uv: new Float32Array([0, 0, 1, 0, 0, 1]),
                joints: new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]),
                weights: new Float32Array([
                    0.5, 0.5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
                ]),
                index: new Uint32Array([0, 1, 2]),
                material: 0,
                targets: [
                    {
                        name: "happy",
                        indices: new Uint32Array([2]),
                        position: new Float32Array([0, 0.01, 0]),
                        normal: new Float32Array([0, 0.5, 0]),
                    },
                ],
            },
        ],
        images: [{ mime: "image/png", bytes: new Uint8Array([1, 2, 3]) }],
        materials: [{ name: "Body", colour: 0 }],
        expressions: [
            { name: "happy", binds: [{ mesh: 0, target: 0, weight: 1 }] },
        ],
        gazeFrom: [0, 0.06, 0.08],
        meta: { name: "test", authors: ["someone"], licenseUrl: "about:blank" },
    };
}

describe("writeVrm", () => {
    it("writes a binary glTF whose lengths add up", () => {
        const bytes = writeVrm(input());
        const { view, json, jsonLength, bin } = read(bytes);
        expect(view.getUint32(0, true)).toBe(0x46546c67);
        expect(view.getUint32(8, true)).toBe(bytes.length);
        expect(jsonLength % 4).toBe(0);
        expect(bin.length).toBe(json.buffers[0].byteLength);
        for (const v of json.bufferViews) {
            expect(v.byteOffset % 4).toBe(0);
            expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(bin.length);
        }
    });

    it("sets each joint by its distance from its parent", () => {
        const { json } = read(writeVrm(input()));
        expect(json.nodes[0].translation).toEqual([0, 1, 0]);
        expect(json.nodes[1].translation[1]).toBeCloseTo(0.5);
        expect(json.nodes[0].children).toEqual([1]);
        expect(json.skins[0].joints).toEqual([0, 1]);
    });

    it("names the humanoid bones and the expressions", () => {
        const { json } = read(writeVrm(input()));
        const vrm = json.extensions.VRMC_vrm;
        expect(vrm.specVersion).toBe("1.0");
        expect(vrm.humanoid.humanBones).toEqual({
            hips: { node: 0 },
            head: { node: 1 },
        });
        const bind = vrm.expressions.preset.happy.morphTargetBinds[0];
        expect(json.nodes[bind.node].mesh).toBe(0);
        expect(bind.index).toBe(0);
        expect(vrm.meta.name).toBe("test");
    });

    it("stores a morph target as the vertices that move", () => {
        const { json } = read(writeVrm(input()));
        const target = json.meshes[0].primitives[0].targets[0];
        const moved = json.accessors[target.POSITION];
        expect(moved.count).toBe(3);
        expect(moved.sparse.count).toBe(1);
        expect(moved.max[1]).toBeCloseTo(0.01);
        expect(json.meshes[0].extras.targetNames).toEqual(["happy"]);
    });

    it("keeps weights whole when stored as bytes", () => {
        const { json, bin } = read(writeVrm(input()));
        const weights =
            json.accessors[json.meshes[0].primitives[0].attributes.WEIGHTS_0];
        expect(weights.normalized).toBe(true);
        const at = json.bufferViews[weights.bufferView].byteOffset;
        for (let v = 0; v < 3; v++) {
            const four = bin.subarray(at + v * 4, at + v * 4 + 4);
            expect(four[0] + four[1] + four[2] + four[3]).toBe(255);
        }
    });

    it("asks for the quantization extension only when compact", () => {
        const plain = read(writeVrm(input())).json;
        expect(plain.extensionsRequired).toBeUndefined();
        const normal = plain.meshes[0].primitives[0].attributes.NORMAL;
        expect(plain.accessors[normal].componentType).toBe(5126);
        const compact = read(writeVrm({ ...input(), compact: true })).json;
        expect(compact.extensionsRequired).toEqual(["KHR_mesh_quantization"]);
        const small = compact.meshes[0].primitives[0].attributes.NORMAL;
        expect(compact.accessors[small].componentType).toBe(5120);
        expect(
            compact.bufferViews[compact.accessors[small].bufferView].byteStride
        ).toBe(4);
    });

    it("tints a material, and writes a mesh with no expressions", () => {
        const still = input();
        delete still.meshes[0].targets;
        still.expressions = [];
        still.materials[0].tint = [0.5, 0.25, 0.1];
        const { json } = read(writeVrm(still));
        expect(json.materials[0].pbrMetallicRoughness.baseColorFactor).toEqual([
            0.5, 0.25, 0.1, 1,
        ]);
        expect(json.meshes[0].primitives[0].targets).toBeUndefined();
        expect(json.extensions.VRMC_vrm.expressions.preset).toEqual({});
    });
});

describe("keepUsed", () => {
    it("drops the vertices no triangle uses", () => {
        const mesh = input().meshes[0];
        const more = keepUsed({
            ...mesh,
            position: new Float32Array([9, 9, 9, ...mesh.position]),
            normal: new Float32Array([1, 0, 0, ...mesh.normal]),
            uv: new Float32Array([0.5, 0.5, ...mesh.uv]),
            joints: new Uint8Array([1, 0, 0, 0, ...mesh.joints]),
            weights: new Float32Array([1, 0, 0, 0, ...mesh.weights]),
            index: new Uint32Array([3, 1, 2]),
        });
        expect([...more.index]).toEqual([0, 1, 2]);
        expect([...more.position]).toEqual([0, 1, 0, 0, 0, 0, 1, 0, 0]);
        expect([...more.uv]).toEqual([0, 1, 0, 0, 1, 0]);
        expect(more.weights.length).toBe(12);
    });
});
