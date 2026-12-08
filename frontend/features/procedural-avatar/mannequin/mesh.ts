import { MeshoptSimplifier } from "meshoptimizer";
import { meshField } from "../kernel/mesher";
import { gradient } from "../kernel/sdf";
import {
    MANNEQUIN_BONES,
    mannequinBase,
    type MannequinBase,
    type MannequinProportions,
} from "./base";

/**
 * The mannequin as triangles. Its surface is cut into a fine mesh once,
 * then thinned to a few levels of detail that all share one set of
 * vertices: each level is a list of triangles over it, the coarser ones
 * using fewer of the same vertices. Every vertex keeps the surface's own
 * normal, so even the coarsest level is shaded as the smooth surface.
 *
 * Each vertex is carried by the bones of the parts it lies on, so the
 * mannequin can be posed and moved as any humanoid avatar is.
 */
export interface MannequinMesh {
    positions: Float32Array;
    normals: Float32Array;
    /** Four bones a vertex, by their place in `MANNEQUIN_BONES`. */
    skinIndex: Uint16Array;
    skinWeight: Float32Array;
    /** Triangle lists, finest first. */
    levels: Uint32Array[];
}

/**
 * The triangles each level aims at, finest first. The first is for a
 * figure seen close (one's own avatar, nearer than a few metres); the
 * second, which a room draws, stays under the 2,000 a figure avatar may
 * have in one; the last two are for figures further off.
 */
export const MANNEQUIN_LEVELS = [4000, 1800, 700, 260] as const;

/** The level a room draws its figures at, from a few metres off. */
export const ROOM_LEVEL = 1;

/** Edge of a cell of the fine mesh it is thinned from, in metres. */
const CELL = 0.0065;

/**
 * How much more of the head's surface a level keeps than of the rest of
 * the body: the head is what is looked at, and it carries the eyes.
 */
const HEAD_WEIGHT = 3;

/**
 * How far a part's hold on a vertex reaches past its own surface: about
 * the width of a joint's bend. Less makes joints bend more sharply.
 */
const HOLD = 0.012;

/** Make the mannequin's mesh. Its levels need the simplifier, so it waits. */
export async function mannequinMesh(
    base: MannequinBase = mannequinBase(),
    levels: readonly number[] = MANNEQUIN_LEVELS
): Promise<MannequinMesh> {
    await MeshoptSimplifier.ready;
    const fine = meshField(base.surface, {
        min: base.min,
        max: base.max,
        cell: CELL,
    });
    // Thinned in a space where the head is larger, so that the same error
    // costs more there and the head keeps more of its triangles.
    const neckY = base.joints.neck[1];
    const headY = base.head.centre[1];
    const weighted = new Float32Array(fine.positions.length);
    for (let v = 0; v < fine.positions.length; v += 3) {
        const y = fine.positions[v + 1];
        const t = Math.min(1, Math.max(0, (y - neckY) / (headY - neckY)));
        const grow = 1 + (HEAD_WEIGHT - 1) * t * t * (3 - 2 * t);
        weighted[v] = fine.positions[v] * grow;
        weighted[v + 1] = neckY + (y - neckY) * grow;
        weighted[v + 2] = fine.positions[v + 2] * grow;
    }
    const lists: Uint32Array[] = [];
    let from = fine.indices;
    for (const triangles of levels) {
        const [thinned] = MeshoptSimplifier.simplify(
            from,
            weighted,
            3,
            triangles * 3,
            1
        );
        lists.push(thinned);
        from = thinned;
    }
    // Keep only the vertices the finest level uses; the coarser use a
    // subset of them.
    const used = new Int32Array(fine.positions.length / 3).fill(-1);
    let count = 0;
    for (const index of lists[0]) if (used[index] < 0) used[index] = count++;
    const positions = new Float32Array(count * 3);
    for (let v = 0; v < used.length; v++)
        if (used[v] >= 0)
            positions.set(
                fine.positions.subarray(v * 3, v * 3 + 3),
                used[v] * 3
            );
    const renumbered = lists.map((list) =>
        Uint32Array.from(list, (index) => used[index])
    );
    const { normals, skinIndex, skinWeight } = carried(base, positions);
    return { positions, normals, skinIndex, skinWeight, levels: renumbered };
}

/**
 * Each vertex's normal, from the surface itself, and the bones that carry
 * it: every part holds it by how near the part's own surface is, against
 * the nearest part's, so where two parts blend (an elbow, a shoulder)
 * both bones carry it, by shares that run smoothly from one to the other.
 */
export function carried(base: MannequinBase, positions: Float32Array) {
    const count = positions.length / 3;
    const normals = new Float32Array(count * 3);
    const skinIndex = new Uint16Array(count * 4);
    const skinWeight = new Float32Array(count * 4);
    const boneOf = new Map(MANNEQUIN_BONES.map(([name], i) => [name, i]));
    const g: [number, number, number] = [0, 0, 0];
    const distances = new Float64Array(base.parts.length);
    const byBone = new Float64Array(MANNEQUIN_BONES.length);
    for (let v = 0; v < count; v++) {
        const [x, y, z] = [
            positions[v * 3],
            positions[v * 3 + 1],
            positions[v * 3 + 2],
        ];
        gradient(base.surface, x, y, z, 0.0006, g);
        const length = Math.hypot(g[0], g[1], g[2]) || 1;
        normals.set([g[0] / length, g[1] / length, g[2] / length], v * 3);

        let nearest = Infinity;
        base.parts.forEach((part, i) => {
            distances[i] = part.shape.eval(x, y, z);
            nearest = Math.min(nearest, distances[i]);
        });
        byBone.fill(0);
        base.parts.forEach((part, i) => {
            const hold = Math.exp(-(distances[i] - nearest) / HOLD);
            byBone[boneOf.get(part.bone)] += hold;
        });
        // The four that hold it most, in shares that add up to one.
        const order = Array.from(byBone.keys())
            .sort((a, b) => byBone[b] - byBone[a])
            .slice(0, 4);
        const total = order.reduce((sum, bone) => sum + byBone[bone], 0);
        order.forEach((bone, k) => {
            skinIndex[v * 4 + k] = bone;
            skinWeight[v * 4 + k] = byBone[bone] / total;
        });
    }
    return { normals, skinIndex, skinWeight };
}

/** Triangles in a list of them. */
export const trianglesIn = (list: Uint32Array) => list.length / 3;

export type { MannequinProportions };
