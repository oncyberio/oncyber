/**
 * Turns a person's numbers into something to draw: one mesh for skin,
 * mouth and eyes, and hair as strands (brows and lashes, and the hair
 * of the head when a style is given). Nothing here is a picture; the
 * skin, eyes, brows and hair are worked out from the shape.
 */
import * as THREE from "three/webgpu";
import { EYE_BROWN, eyeFrame, eyeMaterial } from "./eyes";
import type { EyeLook } from "./eyes";
import { faceMaps } from "./face";
import { growFaceHair } from "./faceHair";
import { growGroom } from "./groom";
import type { HairStyle } from "./hair";
import { smoothNormals } from "./mesh";
import { placeJoints, shapePerson } from "./person";
import type { PersonData } from "./person";
import { RELAXED, posePerson } from "./pose";
import type { Pose } from "./pose";
import { createStrandHair } from "./strandHair";
import type { StrandHair } from "./strandHair";
import { SKIN_DEFAULT, skinMaterial } from "./skin";
import type { SkinLook } from "./skin";

export interface PersonLook {
    /** Weights of the head's shape modes; none is the average head. */
    head?: ArrayLike<number>;
    /** Weights of the body's shape modes; none is the average body. */
    body?: ArrayLike<number>;
    skin?: Partial<SkinLook>;
    eyes?: EyeLook;
    /** Named expressions, each 0 to 1 (see the data's list). */
    expression?: Record<string, number>;
    /** How much of the scalp is covered by cropped hair, 0 to 1. */
    scalp?: number;
    /** One grey material over everything, to judge the shape alone. */
    clay?: boolean;
    /** Hair as strands, grown in this style. */
    hair?: HairStyle;
    /** How much of the style's strands to grow, 1 for all. */
    hairAmount?: number;
    seed?: number;
    /** How the person stands; none is arms straight out. */
    pose?: Pose;
}

export interface BuiltPerson {
    object: THREE.Group;
    /** Shaped positions, three a source vertex (centimetres). */
    positions: Float32Array;
    triangles: number;
    /**
     * Brows, lashes, then the hair of the head if there is any: all
     * strands, to be told each frame who is looking and where the
     * lights are.
     */
    strands: StrandHair[];
    dispose(): void;
}

export function buildPerson(
    data: PersonData,
    look: PersonLook = {}
): BuiltPerson {
    const shaped = shapePerson(
        data,
        look.head ?? [],
        look.body ?? [],
        look.expression
    );
    const joints = placeJoints(data, shaped);
    const p = look.pose ? posePerson(data, shaped, joints, look.pose) : shaped;
    const n = smoothNormals(data, p);
    const maps = faceMaps(data, data.regions, p, n, data.eyes, {
        scalp: look.scalp ?? 1,
        lashes: 1,
    });

    const count = data.meta.nRender;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const zones = new Float32Array(count * 4);
    const hairs = new Float32Array(count * 4);
    for (let r = 0; r < count; r++) {
        const s = data.src[r];
        position.set(p.subarray(s * 3, s * 3 + 3), r * 3);
        normal.set(n.subarray(s * 3, s * 3 + 3), r * 3);
        zones.set(maps.zones.subarray(s * 4, s * 4 + 4), r * 4);
        hairs.set(maps.hairs.subarray(s * 4, s * 4 + 4), r * 4);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(data.uv, 2));
    geometry.setAttribute("zones", new THREE.BufferAttribute(zones, 4));
    geometry.setAttribute("hairs", new THREE.BufferAttribute(hairs, 4));
    geometry.setIndex(new THREE.BufferAttribute(data.index, 1));

    const plain = (colour: number, roughness: number) =>
        new THREE.MeshPhysicalNodeMaterial({ color: colour, roughness });
    const hidden = new THREE.MeshBasicNodeMaterial({ visible: false });
    const eyes = look.eyes ?? EYE_BROWN;
    // The brows are hairs of their own; under them the skin keeps only
    // their shade.
    const skin = skinMaterial(
        {
            ...look.skin,
            brows: (look.skin?.brows ?? SKIN_DEFAULT.brows) * 0.4,
        },
        look.hair ? 0.45 : 1
    );
    const byGroup: Record<string, THREE.Material> = {
        M_Face: skin.material,
        M_GumsTongue: plain(0x8a3a3a, 0.35),
        M_Teeth: plain(0xe6dfd2, 0.25),
        M_ScleraLeft: eyeMaterial(
            eyeFrame(p, data.eyes.left[0], data.eyes.left[1]),
            eyes
        ).material,
        M_ScleraRight: eyeMaterial(
            eyeFrame(p, data.eyes.right[0], data.eyes.right[1]),
            eyes
        ).material,
    };
    if (look.clay) {
        const clay = plain(0xb0b0b0, 0.6);
        for (const name of Object.keys(byGroup)) byGroup[name] = clay;
    }
    const materials: THREE.Material[] = [];
    data.meta.groups.forEach((group, i) => {
        geometry.addGroup(group.start, group.count, i);
        // The eye's inner surface is not drawn: the outer one shows the
        // iris through the cornea.
        materials.push(byGroup[group.name] ?? hidden);
    });
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const object = new THREE.Group();
    object.add(mesh);

    const owned: { dispose(): void }[] = [geometry, ...materials, hidden];
    const strands: StrandHair[] = [];
    const hairColour = look.skin?.hair ?? SKIN_DEFAULT.hair;
    const strandColour = (gain: number) =>
        hairColour.map((c) => Math.min(1, c * gain)) as [
            number,
            number,
            number
        ];
    if (!look.clay) {
        const face = growFaceHair(data, p, n, maps, {
            brows: look.skin?.brows ?? SKIN_DEFAULT.brows,
            seed: look.seed ?? 1,
        });
        const fine = { rootWidth: 1, sheen: 0.4 };
        for (const hair of [
            createStrandHair(face.brows, {
                ...fine,
                colour: strandColour(0.9),
                width: 0.008,
                tipWidth: 0.3,
            }),
            createStrandHair(face.lashes, {
                ...fine,
                colour: strandColour(0.45),
                width: 0.014,
                tipWidth: 0.15,
            }),
        ]) {
            // Too fine for a shadow map to hold.
            hair.mesh.castShadow = false;
            strands.push(hair);
        }
    }
    if (look.hair && !look.clay) {
        // Long hair falls round the shoulders with the arms down.
        const down = look.pose ? p : posePerson(data, shaped, joints, RELAXED);
        const groom = growGroom(
            data,
            p,
            n,
            maps.hairs,
            look.hair,
            look.seed ?? 1,
            { p: down, n: look.pose ? n : smoothNormals(data, down) },
            look.hairAmount ?? 1,
            maps.scalp
        );
        strands.push(createStrandHair(groom, { colour: strandColour(1.7) }));
    }
    for (const hair of strands) {
        object.add(hair.mesh);
        owned.push(hair);
    }

    return {
        object,
        positions: p,
        triangles: data.index.length / 3,
        strands,
        dispose: () => owned.forEach((o) => o.dispose()),
    };
}
