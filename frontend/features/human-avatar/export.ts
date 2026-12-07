/**
 * A made-up person as an avatar file: shaped, dressed, given hair,
 * painted into pictures and written with its skeleton and expressions.
 */
import { bakeFur, bakeLocks, bakePerson } from "./bake";
import type { Baked } from "./bake";
import { EYE_BROWN } from "./eyeball";
import type { EyeLook } from "./eyeball";
import { faceMaps } from "./face";
import { growHair } from "./hair";
import type { HairStyle } from "./hair";
import { smoothNormals } from "./mesh";
import { clothGap } from "./outfit";
import type { Outfit } from "./outfit";
import { placeJoints, shapePerson } from "./person";
import type { PersonData } from "./person";
import { SKIN_DEFAULT } from "./tone";
import type { SkinLook } from "./tone";
import { writeVrm } from "./vrm";
import type { VrmImage, VrmInput, VrmMesh, VrmTarget } from "./vrm";

export interface AvatarLook {
    name: string;
    head?: ArrayLike<number>;
    body?: ArrayLike<number>;
    skin?: Partial<SkinLook>;
    eyes?: EyeLook;
    freckles?: number;
    outfit?: Outfit;
    /** No style: the scalp's cropped hair alone. */
    hair?: HairStyle;
    seed?: number;
    /** Height as a part of the average person's (about 173 cm). */
    stature?: number;
    /** The pictures' side in texels. */
    size?: number;
}

/** Packs a picture's texels into a file's bytes (JPEG or PNG). */
export type Encode = (
    texels: Uint8Array,
    width: number,
    height: number,
    kind: "colour" | "normal" | "rough" | "hair"
) => Promise<VrmImage>;

export interface AvatarParts {
    input: VrmInput;
    baked: Baked;
    triangles: number;
    hairTriangles: number;
}

/** Everything of an avatar but the file's bytes, to inspect or to write. */
export async function avatarParts(
    data: PersonData,
    look: AvatarLook,
    encode: Encode,
    meta: Partial<VrmInput["meta"]> = {}
): Promise<AvatarParts> {
    const head = look.head ?? [];
    const body = look.body ?? [];
    const skin = { ...SKIN_DEFAULT, ...look.skin };
    const bare = shapePerson(data, head, body);
    const gap = look.outfit ? clothGap(data, look.outfit) : null;
    /** Stands cloth off the skin and the feet on the ground. */
    const dress = (shape: Float32Array) => {
        const out = new Float32Array(shape);
        if (gap) {
            const normals = smoothNormals(data, shape);
            for (let v = data.nHead; v < data.meta.nSrc; v++)
                for (let c = 0; c < 3; c++)
                    out[v * 3 + c] += normals[v * 3 + c] * gap[v];
        }
        return out;
    };
    const dressed = dress(bare);
    let ground = Infinity;
    for (let v = 0; v < data.meta.nSrc; v++)
        ground = Math.min(ground, dressed[v * 3 + 1]);
    const stature = look.stature ?? 1;
    /** Feet on the ground, and as tall as asked. */
    const stand = (shape: Float32Array) => {
        for (let v = 0; v < data.meta.nSrc; v++) {
            shape[v * 3] *= stature;
            shape[v * 3 + 1] = (shape[v * 3 + 1] - ground) * stature;
            shape[v * 3 + 2] *= stature;
        }
        return shape;
    };
    const p = stand(dressed);
    const n = smoothNormals(data, p);
    const maps = faceMaps(data, data.regions, p, n, data.eyes, {
        scalp: 1,
        lashes: 1,
    });
    const at = placeJoints(data, p);

    const baked = bakePerson(
        data,
        p,
        n,
        maps,
        {
            skin,
            eyes: look.eyes ?? EYE_BROWN,
            outfit: look.outfit,
            freckles: look.freckles,
            hair: !!look.hair,
        },
        look.size ?? 2048
    );
    // A dark patch for the lashes, in the room the layout leaves free.
    const tile = data.hairTile;
    const size = baked.size;
    for (
        let y = Math.floor(tile[1] * size);
        y < Math.ceil((tile[1] + tile[3]) * size);
        y++
    )
        for (
            let x = Math.floor(tile[0] * size);
            x < Math.ceil((tile[0] + tile[2]) * size);
            x++
        ) {
            const t = (y * size + x) * 4;
            baked.colour.set([14, 10, 8, 255], t);
            baked.normal.set([128, 128, 255, 255], t);
            baked.rough.set([255, 140, 0, 255], t);
        }
    const lashUv = [tile[0] + tile[2] / 2, tile[1] + tile[3] / 2];

    // The drawn mesh: every render vertex a drawn triangle uses.
    const drawn: number[] = [];
    for (const group of data.meta.groups) {
        if (group.name.startsWith("M_Iris")) continue;
        for (let i = group.start; i < group.start + group.count; i++)
            drawn.push(data.index[i]);
    }
    const remap = new Int32Array(data.meta.nRender).fill(-1);
    const from: number[] = [];
    for (const r of drawn)
        if (remap[r] < 0) {
            remap[r] = from.length;
            from.push(r);
        }
    const lashes = maps.lashes;
    const lashCount = lashes.position.length / 3;
    const count = from.length + lashCount * 2;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const joints = new Uint8Array(count * 4);
    const weights = new Float32Array(count * 4);
    const headJoint = data.joints.findIndex((j) => j.humanoid === "head");
    from.forEach((r, i) => {
        const s = data.src[r];
        for (let c = 0; c < 3; c++) {
            position[i * 3 + c] = p[s * 3 + c] * 0.01;
            normal[i * 3 + c] = n[s * 3 + c];
        }
        uv[i * 2] = data.uv[r * 2];
        uv[i * 2 + 1] = data.uv[r * 2 + 1];
        for (let c = 0; c < 4; c++) {
            joints[i * 4 + c] = data.skinJoints[s * 4 + c];
            weights[i * 4 + c] = data.skinWeights[s * 4 + c];
        }
    });
    // Lashes, both faces (the body's material draws one side only).
    for (let face = 0; face < 2; face++)
        for (let l = 0; l < lashCount; l++) {
            const i = from.length + face * lashCount + l;
            for (let c = 0; c < 3; c++) {
                position[i * 3 + c] = lashes.position[l * 3 + c] * 0.01;
                normal[i * 3 + c] = lashes.normal[l * 3 + c] * (face ? -1 : 1);
            }
            uv.set(lashUv, i * 2);
            joints[i * 4] = headJoint;
            weights[i * 4] = 1;
        }
    const index = new Uint32Array(drawn.length + lashes.index.length * 2);
    drawn.forEach((r, i) => (index[i] = remap[r]));
    for (let i = 0; i < lashes.index.length; i += 3) {
        const o = drawn.length + i * 2;
        const a = from.length + lashes.index[i];
        const b = from.length + lashes.index[i + 1];
        const c = from.length + lashes.index[i + 2];
        index.set([a, b, c, a + lashCount, c + lashCount, b + lashCount], o);
    }

    // Expressions: where the face goes, as the vertices that move.
    const targets: VrmTarget[] = data.expressions.names.map((name) => {
        const shaped = stand(
            dress(shapePerson(data, head, body, { [name]: 1 }))
        );
        const turned = smoothNormals(data, shaped);
        const moved = new Uint8Array(data.meta.nSrc);
        for (let v = 0; v < data.nHead; v++) {
            const far = Math.hypot(
                shaped[v * 3] - p[v * 3],
                shaped[v * 3 + 1] - p[v * 3 + 1],
                shaped[v * 3 + 2] - p[v * 3 + 2]
            );
            const bent = Math.hypot(
                turned[v * 3] - n[v * 3],
                turned[v * 3 + 1] - n[v * 3 + 1],
                turned[v * 3 + 2] - n[v * 3 + 2]
            );
            if (far > 0.02 || bent > 0.06) moved[v] = 1;
        }
        const indices: number[] = [];
        const dp: number[] = [];
        const dn: number[] = [];
        from.forEach((r, i) => {
            const s = data.src[r];
            if (!moved[s]) return;
            indices.push(i);
            for (let c = 0; c < 3; c++) {
                dp.push((shaped[s * 3 + c] - p[s * 3 + c]) * 0.01);
                dn.push(turned[s * 3 + c] - n[s * 3 + c]);
            }
        });
        // Lashes go with the lid they grow from.
        for (let face = 0; face < 2; face++)
            for (let l = 0; l < lashCount; l++) {
                const a = lashes.roots[l * 2];
                const b = lashes.roots[l * 2 + 1];
                if (!moved[a] && !moved[b]) continue;
                const t = lashes.rootMix[l];
                indices.push(from.length + face * lashCount + l);
                for (let c = 0; c < 3; c++) {
                    const da = shaped[a * 3 + c] - p[a * 3 + c];
                    const db = shaped[b * 3 + c] - p[b * 3 + c];
                    dp.push((da + (db - da) * t) * 0.01);
                    dn.push(0);
                }
            }
        if (!indices.length) {
            indices.push(0);
            dp.push(0, 0, 0);
            dn.push(0, 0, 0);
        }
        return {
            name,
            indices: new Uint32Array(indices),
            position: new Float32Array(dp),
            normal: new Float32Array(dn),
        };
    });

    const meshes: VrmMesh[] = [
        {
            name: "Body",
            position,
            normal,
            uv,
            joints,
            weights,
            index,
            material: 0,
            targets,
        },
    ];
    const images: VrmImage[] = [
        await encode(baked.colour, size, size, "colour"),
        await encode(baked.normal, size, size, "normal"),
        await encode(baked.rough, size, size, "rough"),
    ];
    const materials: VrmInput["materials"] = [
        { name: "Body", colour: 0, normal: 1, rough: 2 },
    ];
    let hairTriangles = 0;
    if (look.hair) {
        const hair = growHair(
            data,
            p,
            n,
            maps.hairs,
            look.hair,
            look.seed ?? 1
        );
        const vertices = hair.position.length / 3;
        const hairJoints = new Uint8Array(vertices * 4);
        const hairWeights = new Float32Array(vertices * 4);
        for (let v = 0; v < vertices; v++) {
            // Hair is carried with the skin it grows from.
            const s = hair.root[v];
            hairJoints.set(data.skinJoints.subarray(s * 4, s * 4 + 4), v * 4);
            hairWeights.set(data.skinWeights.subarray(s * 4, s * 4 + 4), v * 4);
        }
        // The pictures are grey; the hair's colour comes with each vertex.
        const tint = skin.hair.map((c) => Math.min(1, c * 1.7));
        const colour = new Float32Array(hair.colour);
        for (let v = 0; v < vertices; v++)
            for (let c = 0; c < 3; c++) colour[v * 4 + c] *= tint[c];
        meshes.push({
            name: "Hair",
            position: hair.position.map((x) => x * 0.01),
            normal: hair.normal,
            uv: hair.uv,
            colour,
            joints: hairJoints,
            weights: hairWeights,
            index: hair.index,
            material: 1,
        });
        if (hair.kind === "fur")
            images.push({
                ...(await encode(bakeFur(!!look.hair.curly), 256, 256, "hair")),
                repeat: true,
            });
        else images.push(await encode(bakeLocks(), 512, 256, "hair"));
        materials.push({
            name: "Hair",
            colour: 3,
            roughness: hair.kind === "fur" ? 0.9 : 0.72,
            doubleSided: hair.kind === "locks",
            cutout: 0.5,
        });
        hairTriangles = hair.index.length / 3;
    }

    // The format's expression names; "blink" closes both eyes.
    const expressions = data.expressions.names.map((name, target) => ({
        name,
        binds: [{ mesh: 0, target, weight: 1 }],
    }));
    const left = data.expressions.names.indexOf("blinkLeft");
    const right = data.expressions.names.indexOf("blinkRight");
    if (left >= 0 && right >= 0)
        expressions.push({
            name: "blink",
            binds: [
                { mesh: 0, target: left, weight: 1 },
                { mesh: 0, target: right, weight: 1 },
            ],
        });
    const jointAt = (name: string) => {
        const j = data.joints.findIndex((joint) => joint.humanoid === name);
        return [at[j * 3], at[j * 3 + 1], at[j * 3 + 2]];
    };
    const headAt = jointAt("head");
    const eyeL = jointAt("leftEye");
    const eyeR = jointAt("rightEye");
    const input: VrmInput = {
        joints: data.joints.map((joint, j) => ({
            name: joint.name,
            parent: joint.parent,
            humanoid: joint.humanoid,
            at: [at[j * 3] * 0.01, at[j * 3 + 1] * 0.01, at[j * 3 + 2] * 0.01],
        })),
        meshes,
        images,
        materials,
        expressions,
        gazeFrom: [0, 1, 2].map(
            (c) => ((eyeL[c] + eyeR[c]) / 2 - headAt[c]) * 0.01
        ) as [number, number, number],
        meta: {
            name: look.name,
            authors: ["Oncyber"],
            licenseUrl: "https://vrm.dev/licenses/1.0/",
            ...meta,
        },
    };
    return {
        input,
        baked,
        triangles: index.length / 3,
        hairTriangles,
    };
}

export async function personToVrm(
    data: PersonData,
    look: AvatarLook,
    encode: Encode,
    meta: Partial<VrmInput["meta"]> = {}
): Promise<Uint8Array> {
    return writeVrm((await avatarParts(data, look, encode, meta)).input);
}
