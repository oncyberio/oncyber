import * as THREE from "three/webgpu";
import {
    SUMMER_COLOURS,
    SUMMER_MODEL_URL,
    summerDefault,
    summerShapeKey,
    type SummerKit,
} from "../summerKit";
import {
    SLOT,
    SLOTS,
    paintSummer,
    type Rgb,
    type SlotColours,
    type SummerKitData,
} from "./kit";
import { makeShades } from "./shades";

export { SUMMER_MODEL_URL };
const KIT_URL = "/models/summer-kit";

/** How far out the blaze's rays reach, beyond the head, against Summer's. */
const BLAZE = 1.9;

export interface SummerKitFiles {
    data: SummerKitData;
    /** The map, RGBA. */
    map: Uint8ClampedArray;
}

let loading: Promise<SummerKitFiles> | null = null;

/** A picture's pixels, as its file has them. */
async function pixelsOf(
    source: CanvasImageSource & { width: number; height: number }
) {
    const canvas =
        typeof OffscreenCanvas !== "undefined"
            ? new OffscreenCanvas(source.width, source.height)
            : Object.assign(document.createElement("canvas"), {
                  width: source.width,
                  height: source.height,
              });
    const context = canvas.getContext("2d", {
        willReadFrequently: true,
    }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    context.drawImage(source, 0, 0);
    return context.getImageData(0, 0, source.width, source.height).data;
}

/** Summer's own picture, as read from the first of its models worn. */
let reading: Promise<Uint8ClampedArray> | null = null;

/** The kit, fetched once a page. */
export function loadSummerKit(): Promise<SummerKitFiles> {
    loading ??= (async () => {
        const [data, picture] = await Promise.all([
            fetch(`${KIT_URL}.json`).then((response) => {
                if (!response.ok) throw new Error("No Summer kit");
                return response.json() as Promise<SummerKitData>;
            }),
            fetch(`${KIT_URL}.png`)
                .then((response) => {
                    if (!response.ok) throw new Error("No Summer kit");
                    return response.blob();
                })
                .then((blob) =>
                    createImageBitmap(blob, {
                        premultiplyAlpha: "none",
                        colorSpaceConversion: "none",
                    })
                ),
        ]);
        const map = await pixelsOf(picture);
        picture.close();
        return { data, map };
    })();
    loading.catch(() => {
        loading = null;
    });
    return loading;
}

/**
 * A palette colour as the picture's bytes. Read from its hex as it is:
 * the picture is sRGB, as the palette is (`THREE.Color` would make it
 * linear, and paint everything too dark).
 */
export const rgbOf = (index: number): Rgb => {
    const hex = parseInt(SUMMER_COLOURS[index].colour.slice(1), 16);
    return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
};

/**
 * The colour each slot of the map is painted, from the kit's choices:
 * null where Summer's own picture is kept.
 */
export function slotColours(kit: SummerKit): SlotColours {
    const drawn = summerDefault();
    const paint = (choice: number, summers: number) =>
        choice === summers ? null : rgbOf(choice);
    const colours: SlotColours = new Array(SLOTS).fill(null);
    // Summer's head is shaded for Summer's shades: with others, or none,
    // it is painted from the map, which leaves their shadow out.
    colours[SLOT.SKIN] =
        kit.shades === drawn.shades
            ? paint(kit.skin, drawn.skin)
            : rgbOf(kit.skin);
    colours[SLOT.ARM] = kit.sleeves
        ? rgbOf(kit.tee)
        : paint(kit.skin, drawn.skin);
    colours[SLOT.LEG] = kit.legs
        ? rgbOf(kit.bottoms)
        : paint(kit.skin, drawn.skin);
    // Without its print, all the tee is painted, so where the print was
    // matches the rest.
    colours[SLOT.TEE] = kit.print ? rgbOf(kit.tee) : paint(kit.tee, drawn.tee);
    colours[SLOT.LINES] = paint(kit.lines, drawn.lines);
    colours[SLOT.BOTTOMS] = paint(kit.bottoms, drawn.bottoms);
    colours[SLOT.SOCKS] = paint(kit.socks, drawn.socks);
    colours[SLOT.STRIPES] = paint(kit.stripes, drawn.stripes);
    // Shoes and what is made here are painted from plain colours on the
    // map, never Summer's picture.
    colours[SLOT.SHOES] = rgbOf(kit.shoes);
    colours[SLOT.LENS] = rgbOf(kit.lens);
    colours[SLOT.MARK] = rgbOf(kit.mark);
    // Summer's own crosses, unless other marks are chosen.
    colours[SLOT.PAINTED_MARK] =
        kit.marks === 0 ? paint(kit.mark, drawn.mark) : rgbOf(kit.lens);
    return colours;
}

/** Summer's mesh: the one skinned mesh of its model. */
function meshOf(scene: THREE.Object3D) {
    let found: THREE.SkinnedMesh | null = null;
    scene.traverse((object) => {
        if (!found && (object as THREE.SkinnedMesh).isSkinnedMesh)
            found = object as THREE.SkinnedMesh;
    });
    if (!found) throw new Error("Summer's model has no skinned mesh");
    return found as THREE.SkinnedMesh;
}

/**
 * Where a ray's corner is in a blaze: as far again past the head, and
 * then some (`BLAZE` times as far), in the mesh's own space.
 */
export function blazed(x: number, y: number, data: SummerKitData) {
    const { centre, radius } = data.head;
    const dx = x - centre[0];
    const dy = y - centre[1];
    const out = Math.hypot(dx, dy);
    if (out <= radius) return [x, y];
    const to = radius + (out - radius) * BLAZE;
    return [centre[0] + (dx / out) * to, centre[1] + (dy / out) * to];
}

/**
 * What making anything of Summer's model (as the lobby's loader reads it)
 * needs: the kit, its one mesh, its head bone's place in the skeleton,
 * and its own picture as its file has it.
 */
export async function openSummer(scene: THREE.Object3D) {
    const { data, map } = await loadSummerKit();
    const mesh = meshOf(scene);
    const material = mesh.material as THREE.MeshBasicMaterial;
    const picture = material.map;
    if (!picture?.image) throw new Error("Summer's model has no picture");
    // Every Summer model's picture is the same: read once a page.
    if (!reading) {
        reading = pixelsOf(picture.image);
        reading.catch(() => {
            reading = null;
        });
    }
    const original = await reading;
    if (original.length !== map.length)
        throw new Error("Summer's picture is not the one its kit was made for");
    const head = mesh.skeleton.bones.findIndex((bone) =>
        /Head$/.test(bone.name)
    );
    if (head < 0) throw new Error("Summer's model has no head bone");
    return { data, map, mesh, head, original };
}

/**
 * Summer's mesh as a kit shapes it: rays and shades left, moved or made,
 * shoes painted from the map's strip. `source` is Summer's own geometry,
 * which is left as it is.
 */
export function shapeSummer(
    source: THREE.BufferGeometry,
    data: SummerKitData,
    kit: SummerKit,
    headJoint: number
) {
    const index = source.getIndex().array;
    const position = source.getAttribute("position");
    const triangles = index.length / 3;
    if (data.pieces.length !== triangles)
        throw new Error("Summer's model is not the one its kit was made for");
    const { centre, radius } = data.head;
    const keep: number[] = [];
    for (let t = 0; t < triangles; t++) {
        const piece = data.pieces[t];
        if (piece === "s" && kit.shades !== 0) continue;
        if (piece === "r") {
            if (kit.head === 1) continue;
            if (kit.head === 3) {
                // Crown: the rays above the head's middle, a little round.
                let y = 0;
                for (let k = 0; k < 3; k++)
                    y += position.getY(index[t * 3 + k]) / 3;
                if (y < centre[1] + radius * 0.3) continue;
            }
        }
        keep.push(t);
    }
    const made =
        kit.shades === 5 ? null : makeShades(data, kit.shades, kit.marks);
    const extra = made
        ? (made.lens.position.length + made.marks.position.length) / 3
        : 0;
    const count = position.count;
    const geometry = new THREE.BufferGeometry();
    // Summer's own vertices, and after them those made here.
    for (const [name, attribute] of Object.entries(source.attributes)) {
        const from = attribute as THREE.BufferAttribute;
        const Array_ = from.array.constructor as new (
            length: number
        ) => THREE.TypedArray;
        const array = new Array_((count + extra) * from.itemSize);
        array.set(from.array as ArrayLike<number>);
        geometry.setAttribute(
            name,
            new THREE.BufferAttribute(array, from.itemSize, from.normalized)
        );
    }
    const at = geometry.getAttribute("position") as THREE.BufferAttribute;
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    // Rays reach further for a blaze.
    if (kit.head === 2) {
        const moved = new Set<number>();
        for (let t = 0; t < triangles; t++) {
            if (data.pieces[t] !== "r") continue;
            for (let k = 0; k < 3; k++) {
                const v = index[t * 3 + k];
                if (moved.has(v)) continue;
                moved.add(v);
                const [x, y] = blazed(at.getX(v), at.getY(v), data);
                at.setXY(v, x, y);
            }
        }
    }
    // Shoes, from the strip.
    let corner = 0;
    for (let t = 0; t < triangles; t++) {
        if (data.pieces[t] !== "f") continue;
        for (let k = 0; k < 3; k++, corner++)
            uv.setXY(
                index[t * 3 + k],
                data.shoeUvs[corner * 2],
                data.shoeUvs[corner * 2 + 1]
            );
    }
    const indices = keep.flatMap((t) => [
        index[t * 3],
        index[t * 3 + 1],
        index[t * 3 + 2],
    ]);
    if (made) {
        const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
        const joints = geometry.getAttribute(
            "skinIndex"
        ) as THREE.BufferAttribute;
        const weights = geometry.getAttribute(
            "skinWeight"
        ) as THREE.BufferAttribute;
        let v = count;
        for (const piece of [made.lens, made.marks])
            for (let i = 0; i < piece.position.length / 3; i++, v++) {
                at.setXYZ(
                    v,
                    piece.position[i * 3],
                    piece.position[i * 3 + 1],
                    piece.position[i * 3 + 2]
                );
                uv.setXY(v, piece.uv[i * 2], piece.uv[i * 2 + 1]);
                normal?.setXYZ(v, 0, 0, -1);
                joints.setXYZW(v, headJoint, 0, 0, 0);
                weights.setXYZW(v, 1, 0, 0, 0);
                indices.push(v);
            }
    }
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

/**
 * Make Summer's model (as the lobby's loader reads it) into the avatar a
 * kit describes, in place. What it returns repaints it for another kit of
 * the same shape (`summerShapeKey`), or says it cannot (false).
 */
export async function wearSummerKit(
    scene: THREE.Object3D,
    kit: SummerKit
): Promise<(next: SummerKit) => boolean> {
    const { data, map, mesh, head, original } = await openSummer(scene);
    const material = mesh.material as THREE.MeshBasicMaterial;
    const picture = material.map;
    const source = mesh.geometry;
    mesh.geometry = shapeSummer(source, data, kit, head);
    source.dispose();
    const size = data.size;
    const pixels = new Uint8Array(size * size * 4);
    paintSummer(map, original, slotColours(kit), kit.print === 0, pixels);
    const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    // As Summer's own picture is drawn: smoothly, and with no smaller copies.
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.name = "SummerKit";
    texture.needsUpdate = true;
    material.map = texture;
    material.needsUpdate = true;
    picture.dispose();
    (picture.image as { close?: () => void }).close?.();
    const shape = summerShapeKey(kit);
    return (next) => {
        if (summerShapeKey(next) !== shape) return false;
        paintSummer(map, original, slotColours(next), next.print === 0, pixels);
        texture.needsUpdate = true;
        return true;
    };
}
