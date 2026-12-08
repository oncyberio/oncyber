import * as THREE from "three/webgpu";
import {
    MANNEQUIN_BONES,
    mannequinBase,
    type MannequinBase,
    type MannequinBone,
} from "./base";
import { createMannequinLooks, type MannequinStyle } from "./look";
import { createMannequinMaterial } from "./material";
import { mannequinMesh, type MannequinMesh } from "./mesh";

/**
 * A mesh's geometry for one level of detail. Every level's geometry
 * shares the same vertex buffers; only its triangle list is its own.
 */
export function mannequinGeometries(mesh: MannequinMesh) {
    const position = new THREE.BufferAttribute(mesh.positions, 3);
    const normal = new THREE.BufferAttribute(mesh.normals, 3);
    const skinIndex = new THREE.Uint16BufferAttribute(mesh.skinIndex, 4);
    const skinWeight = new THREE.BufferAttribute(mesh.skinWeight, 4);
    return mesh.levels.map((list) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", position);
        geometry.setAttribute("normal", normal);
        geometry.setAttribute("skinIndex", skinIndex);
        geometry.setAttribute("skinWeight", skinWeight);
        geometry.setIndex(new THREE.BufferAttribute(list, 1));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        return geometry;
    });
}

/** The mannequin's skeleton at rest, each bone at its joint. */
export function mannequinSkeleton(base: MannequinBase) {
    const bones = {} as Record<MannequinBone, THREE.Bone>;
    for (const [name, parent] of MANNEQUIN_BONES) {
        const bone = new THREE.Bone();
        bone.name = name;
        const at = base.joints[name];
        const from = parent ? base.joints[parent] : [0, 0, 0];
        bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
        if (parent) bones[parent].add(bone);
        bones[name] = bone;
    }
    const skeleton = new THREE.Skeleton(
        MANNEQUIN_BONES.map(([name]) => bones[name])
    );
    return { bones, skeleton, root: bones.hips };
}

/**
 * One mannequin in a style, posable: its bones are humanoid bones by
 * their usual names. One mesh, one material, one draw.
 */
export async function createMannequin(
    style: MannequinStyle,
    options: { base?: MannequinBase; mesh?: MannequinMesh; level?: number } = {}
) {
    const base = options.base ?? mannequinBase();
    const made = options.mesh ?? (await mannequinMesh(base));
    const geometries = mannequinGeometries(made);
    const looks = createMannequinLooks(base, 1);
    looks.set(0, style);
    const material = createMannequinMaterial(base, looks);
    const mesh = new THREE.SkinnedMesh(
        geometries[options.level ?? 0],
        material
    );
    mesh.name = style.id;
    const { bones, skeleton, root } = mannequinSkeleton(base);
    mesh.add(root);
    mesh.bind(skeleton);
    return {
        mesh,
        bones,
        looks,
        base,
        /** Draw with this level of detail: 0 is the finest. */
        setLevel(level: number) {
            mesh.geometry = geometries[Math.min(level, geometries.length - 1)];
        },
        triangles: () => (mesh.geometry.index?.count ?? 0) / 3,
        dispose() {
            geometries.forEach((g) => g.dispose());
            material.dispose();
            looks.dispose();
        },
    };
}

/**
 * Many mannequins standing at rest, each in a look of its own, drawn
 * together: one draw for the lot at one level of detail.
 */
export function createMannequinCrowd(
    base: MannequinBase,
    mesh: MannequinMesh,
    styles: MannequinStyle[],
    level = 0
) {
    const geometries = mannequinGeometries(mesh);
    const looks = createMannequinLooks(base, styles.length);
    styles.forEach((style, i) => looks.set(i, style));
    const material = createMannequinMaterial(base, looks);
    const crowd = new THREE.InstancedMesh(
        geometries[level],
        material,
        styles.length
    );
    crowd.name = "mannequins";
    return {
        crowd,
        looks,
        dispose() {
            geometries.forEach((g) => g.dispose());
            material.dispose();
            looks.dispose();
        },
    };
}
