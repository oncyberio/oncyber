/**
 * Turns a person's numbers into something to draw: one mesh for skin,
 * mouth and eyes, and one for the lashes. Nothing here is a picture;
 * the skin, eyes, brows and hair are worked out from the shape.
 */
import * as THREE from "three/webgpu";
import { EYE_BROWN, eyeFrame, eyeMaterial } from "./eyes";
import type { EyeLook } from "./eyes";
import { faceMaps } from "./face";
import { smoothNormals } from "./mesh";
import { shapePerson } from "./person";
import type { PersonData } from "./person";
import { skinMaterial } from "./skin";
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
}

export interface BuiltPerson {
    object: THREE.Group;
    /** Shaped positions, three a source vertex (centimetres). */
    positions: Float32Array;
    triangles: number;
    lashTriangles: number;
    dispose(): void;
}

export function buildPerson(
    data: PersonData,
    look: PersonLook = {}
): BuiltPerson {
    const p = shapePerson(
        data,
        look.head ?? [],
        look.body ?? [],
        look.expression
    );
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
    const skin = skinMaterial(look.skin);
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
    let lashTriangles = 0;
    if (!look.clay && maps.lashes.index.length) {
        const lashes = new THREE.BufferGeometry();
        lashes.setAttribute(
            "position",
            new THREE.BufferAttribute(maps.lashes.position, 3)
        );
        lashes.setAttribute(
            "normal",
            new THREE.BufferAttribute(maps.lashes.normal, 3)
        );
        lashes.setAttribute("uv", new THREE.BufferAttribute(maps.lashes.uv, 2));
        lashes.setIndex(new THREE.BufferAttribute(maps.lashes.index, 1));
        const hair = look.skin?.hair ?? [0.02, 0.014, 0.01];
        const material = new THREE.MeshPhysicalNodeMaterial({
            color: new THREE.Color(hair[0], hair[1], hair[2]).multiplyScalar(
                0.6
            ),
            roughness: 0.45,
            side: THREE.DoubleSide,
        });
        object.add(new THREE.Mesh(lashes, material));
        owned.push(lashes, material);
        lashTriangles = maps.lashes.index.length / 3;
    }

    return {
        object,
        positions: p,
        triangles: data.index.length / 3,
        lashTriangles,
        dispose: () => owned.forEach((o) => o.dispose()),
    };
}
