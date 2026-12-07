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
import { RELAXED, legsUnderHips, posePerson } from "./pose";
import type { PersonData } from "./person";
import { SKIN_DEFAULT } from "./tone";
import type { SkinLook } from "./tone";
import { keepUsed, writeVrm } from "./vrm";
import type { VrmImage, VrmInput, VrmMesh, VrmTarget } from "./vrm";

export interface AvatarLook {
    name: string;
    head?: ArrayLike<number>;
    body?: ArrayLike<number>;
    skin?: Partial<SkinLook>;
    eyes?: EyeLook;
    freckles?: number;
    outfit?: Outfit;
    /**
     * No style, or one under a centimetre long: the scalp's cropped
     * hair alone, painted on the skin.
     */
    hair?: HairStyle;
    seed?: number;
    /** Height as a part of the average person's (about 173 cm). */
    stature?: number;
    /** The pictures' side in texels. */
    size?: number;
    /**
     * A light version to draw in numbers: no expressions, no inside of
     * the mouth, no lashes, coarser hair, and the skin thinned to about
     * so many triangles.
     */
    light?: { triangles: number; thin: Thin };
}

/**
 * A mesh simplifier: fewer triangles over the same vertices, as a new
 * list of corners. It leaves open edges as they are, so that parts
 * thinned apart still meet.
 */
export type Thin = (
    mesh: {
        position: Float32Array;
        normal: Float32Array;
        uv: Float32Array;
        index: Uint32Array;
    },
    triangles: number
) => Uint32Array;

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
    // At rest the legs go straight under the hips, as motion made for a
    // standard skeleton expects. Faces are untouched by it, so expression
    // shapes need no such step.
    const loose = dress(bare);
    const looseAt = placeJoints(data, loose);
    const dressed = posePerson(
        data,
        loose,
        looseAt,
        legsUnderHips(data, looseAt)
    );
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
    // Hair cut close to the scalp is the skin's own painted hair: copies
    // of the scalp over it add a cap's hard edge, a draw and thousands
    // of triangles, and show nothing the picture does not.
    const worn =
        look.hair && !(look.hair.kind === "fur" && look.hair.length < 1)
            ? look.hair
            : undefined;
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
            hair: !!worn,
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
        // A light version never opens its mouth.
        if (look.light && /Teeth|Gums/.test(group.name)) continue;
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
    const lashCount = look.light ? 0 : lashes.position.length / 3;
    const lashIndex = look.light ? [] : lashes.index;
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
    const index = new Uint32Array(drawn.length + lashIndex.length * 2);
    drawn.forEach((r, i) => (index[i] = remap[r]));
    for (let i = 0; i < lashIndex.length; i += 3) {
        const o = drawn.length + i * 2;
        const a = from.length + lashIndex[i];
        const b = from.length + lashIndex[i + 1];
        const c = from.length + lashIndex[i + 2];
        index.set([a, b, c, a + lashCount, c + lashCount, b + lashCount], o);
    }
    let drawnMesh: VrmMesh = {
        name: "Body",
        position,
        normal,
        uv,
        joints,
        weights,
        index,
        material: 0,
    };
    if (look.light) {
        // The face keeps close to half the triangles; thinned apart, the
        // two meet along the neck, whose edge both leave as it is.
        const { thin, triangles } = look.light;
        const sides: number[][] = [[], []];
        for (let i = 0; i < index.length; i += 3) {
            const corners = [index[i], index[i + 1], index[i + 2]];
            const onHead = corners.every((v) => data.src[from[v]] < data.nHead);
            sides[onHead ? 0 : 1].push(...corners);
        }
        const kept = sides.map((side, k) =>
            thin(
                { position, normal, uv, index: Uint32Array.from(side) },
                Math.round(triangles * (k ? 0.55 : 0.45))
            )
        );
        const all = new Uint32Array(kept[0].length + kept[1].length);
        all.set(kept[0]);
        all.set(kept[1], kept[0].length);
        drawnMesh = keepUsed({ ...drawnMesh, index: all });
    }

    // Expressions: where the face goes, as the vertices that move.
    const names = look.light ? [] : data.expressions.names;
    const targets: VrmTarget[] = names.map((name) => {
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

    if (targets.length) drawnMesh.targets = targets;
    const meshes: VrmMesh[] = [drawnMesh];
    const images: VrmImage[] = [
        await encode(baked.colour, size, size, "colour"),
        await encode(baked.normal, size, size, "normal"),
    ];
    // Drawn in numbers, a person is lit plainly: one roughness will do.
    if (!look.light)
        images.push(await encode(baked.rough, size, size, "rough"));
    const materials: VrmInput["materials"] = [
        look.light
            ? { name: "Body", colour: 0, normal: 1, roughness: 0.62 }
            : { name: "Body", colour: 0, normal: 1, rough: 2 },
    ];
    let hairTriangles = 0;
    if (worn) {
        const down = posePerson(data, p, at, RELAXED);
        const lowered = { p: down, n: smoothNormals(data, down) };
        const hair = growHair(
            data,
            p,
            n,
            maps.hairs,
            look.light ? { ...worn, detail: 0.3 } : worn,
            look.seed ?? 1,
            // Long hair falls round shoulders with the arms down.
            lowered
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
        // The pictures are grey. The hair's colour is the material's, so
        // it holds where vertex colours are not read; those carry each
        // hair's shade and height, and a light version goes without.
        const tint = skin.hair.map((c) => Math.min(1, c * 1.7)) as [
            number,
            number,
            number
        ];
        let hairMesh: VrmMesh = {
            name: "Hair",
            position: hair.position.map((x) => x * 0.01),
            normal: hair.normal,
            uv: hair.uv,
            colour: look.light ? undefined : hair.colour,
            joints: hairJoints,
            weights: hairWeights,
            index: hair.index,
            material: 1,
        };
        if (look.light && hair.kind === "fur") {
            // Every copy of the scalp is thinned the same way. Without a
            // height to each hair the copies end in a hard edge, so they
            // stop short of the hairline and leave it to the painted skin.
            const each = hair.index.length / hair.layers;
            const full = (v: number) => maps.hairs[hair.root[v] * 4 + 3] > 0.62;
            const inner: number[] = [];
            for (let i = 0; i < each; i += 3) {
                const corners = [...hair.index.subarray(i, i + 3)];
                if (corners.every(full)) inner.push(...corners);
            }
            const one = look.light.thin(
                { ...hairMesh, index: Uint32Array.from(inner) },
                Math.round(look.light.triangles * 0.08)
            );
            const all = new Uint32Array(one.length * hair.layers);
            for (let l = 0; l < hair.layers; l++)
                for (let k = 0; k < one.length; k++)
                    all[l * one.length + k] =
                        one[k] + (l * vertices) / hair.layers;
            hairMesh = keepUsed({ ...hairMesh, index: all });
        }
        meshes.push(hairMesh);
        if (hair.kind === "fur")
            images.push({
                ...(await encode(bakeFur(!!worn.curly), 256, 256, "hair")),
                repeat: true,
            });
        else images.push(await encode(bakeLocks(), 512, 256, "hair"));
        materials.push({
            name: "Hair",
            colour: images.length - 1,
            tint,
            roughness: hair.kind === "fur" ? 0.9 : 0.72,
            doubleSided: hair.kind === "locks",
            cutout: 0.5,
        });
        hairTriangles = hairMesh.index.length / 3;
    }

    // The format's expression names; "blink" closes both eyes.
    const expressions = names.map((name, target) => ({
        name,
        binds: [{ mesh: 0, target, weight: 1 }],
    }));
    const left = names.indexOf("blinkLeft");
    const right = names.indexOf("blinkRight");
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
        triangles: drawnMesh.index.length / 3,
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
