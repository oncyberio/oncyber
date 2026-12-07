/**
 * Writes an avatar file (VRM 1.0, a binary glTF) from plain arrays: a
 * skeleton, skinned meshes with sparse morph targets, embedded pictures
 * and the humanoid, expression and gaze tables other viewers read.
 * Lengths are metres; the avatar stands in a T-pose facing +z.
 */
export interface VrmJoint {
    name: string;
    /** Index of the parent joint, or -1; parents come first. */
    parent: number;
    at: [number, number, number];
    /** The humanoid bone this joint is, if it is one. */
    humanoid?: string;
}

export interface VrmTarget {
    name: string;
    /** The vertices that move, in rising order, and how far. */
    indices: Uint32Array;
    position: Float32Array;
    normal: Float32Array;
}

export interface VrmMesh {
    name: string;
    position: Float32Array;
    normal: Float32Array;
    uv: Float32Array;
    /** Four a vertex, linear, multiplied into the picture's texels. */
    colour?: Float32Array;
    /** Four joints a vertex and their weights. */
    joints: Uint8Array;
    weights: Float32Array;
    index: Uint32Array;
    material: number;
    targets?: VrmTarget[];
}

export interface VrmImage {
    mime: "image/jpeg" | "image/png";
    bytes: Uint8Array;
    /** Whether the picture repeats past its edges. */
    repeat?: boolean;
}

export interface VrmMaterial {
    name: string;
    /** Indices into the images. */
    colour: number;
    normal?: number;
    /** Roughness in green, metal in blue. */
    rough?: number;
    roughness?: number;
    doubleSided?: boolean;
    /** Texels less solid than this are not drawn. */
    cutout?: number;
    /** A colour the picture is multiplied by. */
    tint?: [number, number, number];
}

export interface VrmExpression {
    /** One of the format's preset names, such as "happy" or "blink". */
    name: string;
    binds: { mesh: number; target: number; weight: number }[];
}

export interface VrmInput {
    joints: VrmJoint[];
    meshes: VrmMesh[];
    images: VrmImage[];
    materials: VrmMaterial[];
    expressions: VrmExpression[];
    /** The point between the eyes, from the head joint. */
    gazeFrom: [number, number, number];
    /**
     * Stores normals, picture coordinates and morph targets in fewer
     * bytes (the glTF mesh quantization extension, which the loaders
     * this is made for read). Off, the file keeps to plain floats.
     */
    compact?: boolean;
    meta: {
        name: string;
        authors: string[];
        licenseUrl: string;
        version?: string;
        thirdPartyLicenses?: string;
        [key: string]: unknown;
    };
}

const FLOAT = 5126;
const I8 = 5120;
const I16 = 5122;
const U8 = 5121;
const U16 = 5123;
const U32 = 5125;

/** Three bytes a vertex laid out four a vertex, as the format asks. */
function pad4(data: Int8Array): Int8Array {
    const out = new Int8Array((data.length / 3) * 4);
    for (let i = 0; i < data.length / 3; i++)
        out.set(data.subarray(i * 3, i * 3 + 3), i * 4);
    return out;
}

const within = (uv: Float32Array) => uv.every((c) => c >= 0 && c <= 1);

/** A mesh without the vertices no triangle uses. */
export function keepUsed(mesh: VrmMesh): VrmMesh {
    const count = mesh.position.length / 3;
    const to = new Int32Array(count).fill(-1);
    const from: number[] = [];
    const index = mesh.index.map((v) => {
        if (to[v] < 0) {
            to[v] = from.length;
            from.push(v);
        }
        return to[v];
    });
    const pick = <T extends Float32Array | Uint8Array>(
        all: T,
        size: number
    ) => {
        const out = all.slice(0, from.length * size) as T;
        from.forEach((v, i) =>
            out.set(all.subarray(v * size, v * size + size), i * size)
        );
        return out;
    };
    return {
        ...mesh,
        position: pick(mesh.position, 3),
        normal: pick(mesh.normal, 3),
        uv: pick(mesh.uv, 2),
        joints: pick(mesh.joints, 4),
        weights: pick(mesh.weights, 4),
        index,
    };
}

export function writeVrm(input: VrmInput): Uint8Array {
    const chunks: Uint8Array[] = [];
    let length = 0;
    const bufferViews: any[] = [];
    const accessors: any[] = [];
    const view = (data: ArrayBufferView, target?: number, stride?: number) => {
        const bytes = new Uint8Array(
            data.buffer,
            data.byteOffset,
            data.byteLength
        );
        const pad = (4 - (length % 4)) % 4;
        if (pad) {
            chunks.push(new Uint8Array(pad));
            length += pad;
        }
        bufferViews.push({
            buffer: 0,
            byteOffset: length,
            byteLength: bytes.length,
            ...(target ? { target } : {}),
            ...(stride ? { byteStride: stride } : {}),
        });
        chunks.push(bytes);
        length += bytes.length;
        return bufferViews.length - 1;
    };
    const bounds = (data: Float32Array, size: number) => {
        const min = new Array(size).fill(Infinity);
        const max = new Array(size).fill(-Infinity);
        for (let i = 0; i < data.length; i++) {
            const c = i % size;
            if (data[i] < min[c]) min[c] = data[i];
            if (data[i] > max[c]) max[c] = data[i];
        }
        return { min, max };
    };
    const accessor = (
        data: ArrayBufferView & { length: number },
        componentType: number,
        type: string,
        size: number,
        extra: object = {},
        target?: number,
        stride?: number
    ) => {
        accessors.push({
            bufferView: view(data, target, stride),
            componentType,
            count: data.length / size,
            type,
            ...extra,
        });
        return accessors.length - 1;
    };
    const compact = !!input.compact;
    /** Whole steps of a signed range, three or two a vertex. */
    const steps = (data: Float32Array, bits: 8 | 16, most = 1) => {
        const top = bits === 8 ? 127 : 32767;
        const out =
            bits === 8
                ? new Int8Array(data.length)
                : new Int16Array(data.length);
        for (let i = 0; i < data.length; i++)
            out[i] = Math.round(
                Math.min(1, Math.max(-1, data[i] / most)) * top
            );
        return out;
    };
    /** Weights as parts of 255 that add up to exactly 255. */
    const parts = (weights: Float32Array) => {
        const out = new Uint8Array(weights.length);
        for (let v = 0; v < weights.length; v += 4) {
            let sum = 0;
            for (let c = 0; c < 4; c++) sum += weights[v + c];
            let left = 255;
            let most = 0;
            for (let c = 0; c < 4; c++) {
                out[v + c] = Math.round((weights[v + c] / (sum || 1)) * 255);
                left -= out[v + c];
                if (out[v + c] > out[v + most]) most = c;
            }
            out[v + most] += left;
        }
        return out;
    };
    /** Zero everywhere but at the listed vertices. */
    const sparse = (
        count: number,
        indices: Uint32Array,
        values: Float32Array,
        kind: "position" | "normal"
    ) => {
        const extra: any = {};
        let stored: ArrayBufferView = values;
        let componentType = FLOAT;
        if (kind === "position") {
            const b = bounds(values, 3);
            extra.min = b.min.map((v: number) => Math.min(v, 0));
            extra.max = b.max.map((v: number) => Math.max(v, 0));
            if (compact) {
                // Morph moves are small: sixteen bits across the largest.
                // (The extension has no scale for targets, so these are
                // steps of a metre's 32767th: 0.03 mm.)
                stored = steps(values, 16);
                componentType = I16;
                extra.normalized = true;
                extra.min = extra.min.map((v: number) =>
                    Math.max(-1, Math.round(v * 32767) / 32767)
                );
                extra.max = extra.max.map((v: number) =>
                    Math.min(1, Math.round(v * 32767) / 32767)
                );
            }
        } else if (compact) {
            stored = steps(values, 8);
            componentType = I8;
            extra.normalized = true;
        }
        const small = count <= 65535;
        accessors.push({
            componentType,
            count,
            type: "VEC3",
            ...extra,
            sparse: {
                count: indices.length,
                indices: {
                    bufferView: view(
                        small ? new Uint16Array(indices) : indices
                    ),
                    componentType: small ? U16 : U32,
                },
                values: { bufferView: view(stored) },
            },
        });
        return accessors.length - 1;
    };

    // The skeleton: one node a joint, set by its distance from its parent.
    const nodes: any[] = input.joints.map((joint) => {
        const from =
            joint.parent < 0 ? [0, 0, 0] : input.joints[joint.parent].at;
        return {
            name: joint.humanoid ?? joint.name,
            translation: [
                joint.at[0] - from[0],
                joint.at[1] - from[1],
                joint.at[2] - from[2],
            ],
        };
    });
    input.joints.forEach((joint, j) => {
        if (joint.parent < 0) return;
        const parent = nodes[joint.parent];
        (parent.children ??= []).push(j);
    });
    const roots = input.joints
        .map((j, i) => (j.parent < 0 ? i : -1))
        .filter((i) => i >= 0);
    const inverse = new Float32Array(input.joints.length * 16);
    input.joints.forEach((joint, j) => {
        inverse.set(
            [
                1,
                0,
                0,
                0,
                0,
                1,
                0,
                0,
                0,
                0,
                1,
                0,
                -joint.at[0],
                -joint.at[1],
                -joint.at[2],
                1,
            ],
            j * 16
        );
    });
    const skins = [
        {
            joints: input.joints.map((_, j) => j),
            inverseBindMatrices: accessor(inverse, FLOAT, "MAT4", 16),
            skeleton: roots[0],
        },
    ];

    const meshes = input.meshes.map((mesh) => {
        const count = mesh.position.length / 3;
        const small = count <= 65535;
        const primitive: any = {
            attributes: {
                POSITION: accessor(
                    mesh.position,
                    FLOAT,
                    "VEC3",
                    3,
                    bounds(mesh.position, 3),
                    34962
                ),
                NORMAL: compact
                    ? accessor(
                          pad4(steps(mesh.normal, 8) as Int8Array),
                          I8,
                          "VEC3",
                          4,
                          { normalized: true },
                          34962,
                          4
                      )
                    : accessor(mesh.normal, FLOAT, "VEC3", 3, {}, 34962),
                TEXCOORD_0:
                    compact && within(mesh.uv)
                        ? accessor(
                              Uint16Array.from(mesh.uv, (c) =>
                                  Math.round(c * 65535)
                              ),
                              U16,
                              "VEC2",
                              2,
                              { normalized: true },
                              34962
                          )
                        : accessor(mesh.uv, FLOAT, "VEC2", 2, {}, 34962),
                JOINTS_0: accessor(mesh.joints, U8, "VEC4", 4, {}, 34962),
                WEIGHTS_0: accessor(
                    parts(mesh.weights),
                    U8,
                    "VEC4",
                    4,
                    { normalized: true },
                    34962
                ),
            },
            indices: accessor(
                small ? new Uint16Array(mesh.index) : mesh.index,
                small ? U16 : U32,
                "SCALAR",
                1,
                {},
                34963
            ),
            material: mesh.material,
        };
        if (mesh.colour)
            primitive.attributes.COLOR_0 = accessor(
                Uint8Array.from(mesh.colour, (c) =>
                    Math.round(Math.min(1, Math.max(0, c)) * 255)
                ),
                U8,
                "VEC4",
                4,
                { normalized: true },
                34962
            );
        const out: any = { name: mesh.name, primitives: [primitive] };
        if (mesh.targets?.length) {
            primitive.targets = mesh.targets.map((t) => ({
                POSITION: sparse(count, t.indices, t.position, "position"),
                NORMAL: sparse(count, t.indices, t.normal, "normal"),
            }));
            out.extras = { targetNames: mesh.targets.map((t) => t.name) };
            out.weights = mesh.targets.map(() => 0);
        }
        return out;
    });
    const meshNodes = input.meshes.map((mesh, m) => {
        nodes.push({ name: mesh.name, mesh: m, skin: 0 });
        return nodes.length - 1;
    });

    const images = input.images.map((image) => ({
        bufferView: view(image.bytes),
        mimeType: image.mime,
    }));
    const materials = input.materials.map((m) => {
        const out: any = {
            name: m.name,
            pbrMetallicRoughness: {
                baseColorTexture: { index: m.colour },
                metallicFactor: m.rough === undefined ? 0 : 1,
                roughnessFactor: m.rough === undefined ? m.roughness ?? 0.6 : 1,
            },
            doubleSided: !!m.doubleSided,
        };
        if (m.rough !== undefined)
            out.pbrMetallicRoughness.metallicRoughnessTexture = {
                index: m.rough,
            };
        if (m.normal !== undefined) out.normalTexture = { index: m.normal };
        if (m.tint) out.pbrMetallicRoughness.baseColorFactor = [...m.tint, 1];
        if (m.cutout !== undefined) {
            out.alphaMode = "MASK";
            out.alphaCutoff = m.cutout;
        }
        return out;
    });

    const humanBones: Record<string, { node: number }> = {};
    input.joints.forEach((joint, j) => {
        if (joint.humanoid) humanBones[joint.humanoid] = { node: j };
    });
    const preset: Record<string, any> = {};
    for (const e of input.expressions)
        preset[e.name] = {
            morphTargetBinds: e.binds.map((b) => ({
                node: meshNodes[b.mesh],
                index: b.target,
                weight: b.weight,
            })),
            isBinary: false,
            overrideBlink: "none",
            overrideLookAt: "none",
            overrideMouth: "none",
        };
    const range = { inputMaxValue: 90, outputScale: 10 };
    const json = {
        asset: { version: "2.0", generator: "Oncyber" },
        extensionsUsed: compact
            ? ["VRMC_vrm", "KHR_mesh_quantization"]
            : ["VRMC_vrm"],
        ...(compact ? { extensionsRequired: ["KHR_mesh_quantization"] } : {}),
        extensions: {
            VRMC_vrm: {
                specVersion: "1.0",
                meta: {
                    avatarPermission: "onlyAuthor",
                    allowExcessivelyViolentUsage: false,
                    allowExcessivelySexualUsage: false,
                    commercialUsage: "personalNonProfit",
                    allowPoliticalOrReligiousUsage: false,
                    allowAntisocialOrHateUsage: false,
                    creditNotation: "required",
                    allowRedistribution: false,
                    modification: "prohibited",
                    ...input.meta,
                },
                humanoid: { humanBones },
                firstPerson: {
                    meshAnnotations: meshNodes.map((node) => ({
                        node,
                        type: "auto",
                    })),
                },
                lookAt: {
                    offsetFromHeadBone: input.gazeFrom,
                    type: "bone",
                    rangeMapHorizontalInner: range,
                    rangeMapHorizontalOuter: range,
                    rangeMapVerticalDown: range,
                    rangeMapVerticalUp: range,
                },
                expressions: { preset },
            },
        },
        scene: 0,
        scenes: [{ nodes: [...roots, ...meshNodes] }],
        nodes,
        skins,
        meshes,
        materials,
        textures: input.images.map((image, i) => ({
            source: i,
            sampler: image.repeat ? 1 : 0,
        })),
        samplers: [
            { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 },
            { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 },
        ],
        images,
        accessors,
        bufferViews,
        buffers: [{ byteLength: 0 }],
    };
    const tail = (4 - (length % 4)) % 4;
    if (tail) {
        chunks.push(new Uint8Array(tail));
        length += tail;
    }
    json.buffers[0].byteLength = length;
    let text = new TextEncoder().encode(JSON.stringify(json));
    if (text.length % 4) {
        const padded = new Uint8Array(text.length + 4 - (text.length % 4)).fill(
            0x20
        );
        padded.set(text);
        text = padded;
    }
    const total = 12 + 8 + text.length + 8 + length;
    const out = new Uint8Array(total);
    const header = new DataView(out.buffer);
    header.setUint32(0, 0x46546c67, true); // "glTF"
    header.setUint32(4, 2, true);
    header.setUint32(8, total, true);
    header.setUint32(12, text.length, true);
    header.setUint32(16, 0x4e4f534a, true); // "JSON"
    out.set(text, 20);
    let at = 20 + text.length;
    header.setUint32(at, length, true);
    header.setUint32(at + 4, 0x004e4942, true); // "BIN"
    at += 8;
    for (const chunk of chunks) {
        out.set(chunk, at);
        at += chunk.length;
    }
    return out;
}
