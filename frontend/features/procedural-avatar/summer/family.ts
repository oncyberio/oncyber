import * as THREE from "three/webgpu";
import type { SummerKit } from "../summerKit";
import { SLOTS, SUMMER_SLOT_COLOURS, type SummerKitData } from "./kit";
import { makeShades } from "./shades";
import { blazed, slotColours } from "./wear";

/**
 * Every Summer-style avatar as one mesh, so a crowd of them is drawn from
 * one model whatever each wears (the lobby's crowd: lobby/webgpu/
 * summerFamily.ts). The mesh holds every piece any kit can show: Summer's
 * rays and shades, and the shades and marks made for each other choice.
 * Each vertex says which piece it is (`PIECE`), and each visitor's row of
 * the crowd's table of looks (`writeSummerLook`) says which pieces they
 * show and what colour each part of the picture is painted. What a
 * visitor does not show is drawn as nothing.
 */

/** The pieces of the family's mesh. */
export const PIECE = {
    /** Summer's body and head: everyone's. */
    BODY: 0,
    /** Rays below the top of the head: a sun's. */
    RAY: 1,
    /** Rays at the top: a sun's and a crown's. */
    RAY_TOP: 2,
    /** Every ray again, reaching further: a blaze's. */
    BLAZE: 3,
    /** Summer's own shades. */
    SHADES: 4,
    /** The lenses of shades made here, of shapes 1 to 4: 5 to 8. */
    LENS: 5,
    /** Dots on shades of shapes 0 to 4: 9 to 13. */
    DOTS: 9,
    /** Crosses on shades made here, of shapes 1 to 4: 14 to 17. */
    CROSSES: 14,
} as const;
export const PIECES = 18;
/** The vertex attribute that says which piece a vertex is. */
export const SUMMER_PIECE_ATTRIBUTE = "summerPiece";

/** How far up the head a crown's rays start, in head radii from its middle. */
export const CROWN_FROM = 0.3;

/**
 * The pieces a kit shows, a bit each (bit `n` for piece `n`): a whole
 * number below 2¹⁸, which a 32-bit float holds exactly.
 */
export function summerShows(kit: SummerKit) {
    let shows = 1 << PIECE.BODY;
    // A sun has every ray, a crown those at the top, a blaze every ray
    // reaching further, round none.
    if (kit.head === 0) shows |= 1 << PIECE.RAY;
    if (kit.head === 0 || kit.head === 3) shows |= 1 << PIECE.RAY_TOP;
    if (kit.head === 2) shows |= 1 << PIECE.BLAZE;
    if (kit.shades === 0) shows |= 1 << PIECE.SHADES;
    if (kit.shades >= 1 && kit.shades <= 4) {
        shows |= 1 << (PIECE.LENS + kit.shades - 1);
        if (kit.marks === 0) shows |= 1 << (PIECE.CROSSES + kit.shades - 1);
    }
    if (kit.shades <= 4 && kit.marks === 1)
        shows |= 1 << (PIECE.DOTS + kit.shades);
    return shows;
}

/** Texels in a row of the table of looks: a colour a slot, then `LOOK_META`. */
export const LOOK_TEXELS = 16;
/**
 * The texel after the colours: which pieces show (`summerShows`), and
 * whether the print is on (1) or off (0).
 */
export const LOOK_META = SLOTS;

/**
 * Write a kit's row of a crowd's table of looks (four floats a texel) at
 * `row`. Each slot's texel is its colour, 0 to 255, and in its fourth
 * place 1 where the kit paints it, 0 where Summer's own picture is kept:
 * its colour is then Summer's own, for where it meets a painted part.
 */
export function writeSummerLook(
    kit: SummerKit,
    table: Float32Array,
    row: number
) {
    const at = row * LOOK_TEXELS * 4;
    const colours = slotColours(kit);
    for (let slot = 0; slot < SLOTS; slot++) {
        const colour = colours[slot] ?? SUMMER_SLOT_COLOURS[slot];
        table.set(
            [colour[0], colour[1], colour[2], colours[slot] ? 1 : 0],
            at + slot * 4
        );
    }
    table.set(
        [summerShows(kit), kit.print === 0 ? 1 : 0, 0, 0],
        at + LOOK_META * 4
    );
}

/**
 * The family's mesh, made from Summer's own geometry (left as it is):
 * Summer's triangles, a vertex for each piece it is part of, then every
 * piece made here, skinned to the head (`headJoint`). Shoes are painted
 * from the map's strip, as a single avatar's are (wear.ts). Its `uv` and
 * its piece (`SUMMER_PIECE_ATTRIBUTE`) share one buffer, so a crowd's mesh
 * keeps within the vertex buffers every card has.
 */
export function summerFamilyGeometry(
    source: THREE.BufferGeometry,
    data: SummerKitData,
    headJoint: number
) {
    const index = source.getIndex().array;
    const position = source.getAttribute("position");
    const triangles = index.length / 3;
    if (data.pieces.length !== triangles)
        throw new Error("Summer's model is not the one its kit was made for");
    const { centre, radius } = data.head;
    // Summer's vertices, again for each piece they are part of.
    const from: number[] = [];
    const pieceOf: number[] = [];
    const vertexFor = new Map<number, number>();
    const indices: number[] = [];
    const add = (v: number, piece: number) => {
        const key = v * PIECES + piece;
        let at = vertexFor.get(key);
        if (at === undefined) {
            at = from.length;
            vertexFor.set(key, at);
            from.push(v);
            pieceOf.push(piece);
        }
        indices.push(at);
    };
    for (let t = 0; t < triangles; t++) {
        let piece: number = PIECE.BODY;
        if (data.pieces[t] === "s") piece = PIECE.SHADES;
        if (data.pieces[t] === "r") {
            let y = 0;
            for (let k = 0; k < 3; k++)
                y += position.getY(index[t * 3 + k]) / 3;
            piece =
                y < centre[1] + radius * CROWN_FROM ? PIECE.RAY : PIECE.RAY_TOP;
        }
        for (let k = 0; k < 3; k++) add(index[t * 3 + k], piece);
    }
    // The rays again, for a blaze: after Summer's own triangles, which
    // keep their order (the shoes below are found by it).
    for (let t = 0; t < triangles; t++)
        if (data.pieces[t] === "r")
            for (let k = 0; k < 3; k++) add(index[t * 3 + k], PIECE.BLAZE);
    // Shoes, from the strip: as wear.ts paints them, corner by corner.
    const uvOf = from.map((v) => [
        source.getAttribute("uv").getX(v),
        source.getAttribute("uv").getY(v),
    ]);
    let corner = 0;
    for (let t = 0; t < triangles; t++) {
        if (data.pieces[t] !== "f") continue;
        for (let k = 0; k < 3; k++, corner++)
            uvOf[indices[t * 3 + k]] = [
                data.shoeUvs[corner * 2],
                data.shoeUvs[corner * 2 + 1],
            ];
    }
    // Every piece made here.
    const made: { piece: number; position: number[]; uv: number[] }[] = [];
    for (let shape = 1; shape <= 4; shape++) {
        const { lens, marks } = makeShades(data, shape, 0);
        made.push({ piece: PIECE.LENS + shape - 1, ...lens });
        made.push({ piece: PIECE.CROSSES + shape - 1, ...marks });
    }
    for (let shape = 0; shape <= 4; shape++)
        made.push({
            piece: PIECE.DOTS + shape,
            ...makeShades(data, shape, 1).marks,
        });
    const count =
        from.length +
        made.reduce((sum, piece) => sum + piece.position.length / 3, 0);
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(source.attributes)) {
        if (name === "uv") continue;
        const was = attribute as THREE.BufferAttribute;
        const Array_ = was.array.constructor as new (
            length: number
        ) => THREE.TypedArray;
        const array = new Array_(count * was.itemSize);
        from.forEach((v, at) => {
            for (let c = 0; c < was.itemSize; c++)
                array[at * was.itemSize + c] = was.array[v * was.itemSize + c];
        });
        geometry.setAttribute(
            name,
            new THREE.BufferAttribute(array, was.itemSize, was.normalized)
        );
    }
    const surface = new Float32Array(count * 3);
    uvOf.forEach(([u, v], at) => surface.set([u, v, pieceOf[at]], at * 3));
    const at = geometry.getAttribute("position") as THREE.BufferAttribute;
    // A blaze's rays reach further, as wear.ts moves them.
    pieceOf.forEach((piece, v) => {
        if (piece !== PIECE.BLAZE) return;
        const [x, y] = blazed(at.getX(v), at.getY(v), data);
        at.setXY(v, x, y);
    });
    const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
    const joints = geometry.getAttribute("skinIndex") as THREE.BufferAttribute;
    const weights = geometry.getAttribute(
        "skinWeight"
    ) as THREE.BufferAttribute;
    let v = from.length;
    for (const piece of made)
        for (let i = 0; i < piece.position.length / 3; i++, v++) {
            at.setXYZ(
                v,
                piece.position[i * 3],
                piece.position[i * 3 + 1],
                piece.position[i * 3 + 2]
            );
            surface.set(
                [piece.uv[i * 2], piece.uv[i * 2 + 1], piece.piece],
                v * 3
            );
            normal?.setXYZ(v, 0, 0, -1);
            joints.setXYZW(v, headJoint, 0, 0, 0);
            weights.setXYZW(v, 1, 0, 0, 0);
            indices.push(v);
        }
    const shared = new THREE.InterleavedBuffer(surface, 3);
    geometry.setAttribute(
        "uv",
        new THREE.InterleavedBufferAttribute(shared, 2, 0)
    );
    geometry.setAttribute(
        SUMMER_PIECE_ATTRIBUTE,
        new THREE.InterleavedBufferAttribute(shared, 1, 2)
    );
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}
