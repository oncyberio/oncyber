import * as THREE from "three/webgpu";
import {
    attribute,
    exp2,
    float as tslFloat,
    floor,
    fract,
    mix,
    positionLocal,
    sRGBTransferEOTF,
    select,
    texture as textureBinding,
    uint,
    uv,
    uvec2,
    vec3,
    vec4,
} from "three/tsl";
import {
    LOOK_META,
    LOOK_TEXELS,
    SUMMER_PIECE_ATTRIBUTE,
    writeSummerLook,
} from "@features/procedural-avatar/summer/family";
import {
    SLOT,
    type SummerKitData,
} from "@features/procedural-avatar/summer/kit";
import type { SummerKit } from "@features/procedural-avatar/summerKit";

/**
 * How the lobby's crowd draws every Summer-style visitor from one model
 * (procedural-avatar/summer/family.ts): one mesh, one set of baked poses,
 * and the picture painted as each visitor's kit says while it is drawn,
 * from the kit's map and Summer's own picture, both shared. A visitor is
 * a row of a page's table of looks: no picture of their own, nothing to
 * make when they arrive.
 *
 * Each pixel is painted as `paintSummer` paints a texel (summer/kit.ts),
 * at the four texels round it, and those four are mixed as a picture
 * drawn smoothly mixes its own: the same picture a visitor's own painted
 * one would give.
 */

/** The visitor attribute holding which row of its page's table is theirs. */
export const SUMMER_LOOK_ATTRIBUTE = "lobbyLook";

/** What a crowd shares among all its Summer-style visitors. */
export interface SummerCrowd {
    data: SummerKitData;
    /** The kit's map and Summer's own picture, as their bytes are. */
    map: THREE.DataTexture;
    picture: THREE.DataTexture;
    mapNode: ReturnType<typeof textureBinding>;
    pictureNode: ReturnType<typeof textureBinding>;
    /** On the card: both pictures, four bytes a pixel. */
    bytes: number;
    dispose: () => void;
}

function rawTexture(pixels: ArrayLike<number>, size: number) {
    const texture = new THREE.DataTexture(
        Uint8Array.from(pixels),
        size,
        size,
        THREE.RGBAFormat
    );
    // Read texel by texel, as numbers: no filtering, no colour space.
    texture.colorSpace = THREE.NoColorSpace;
    texture.minFilter = texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;
    return texture;
}

export function createSummerCrowd(source: {
    data: SummerKitData;
    map: ArrayLike<number>;
    original: ArrayLike<number>;
}): SummerCrowd {
    const { size } = source.data;
    const map = rawTexture(source.map, size);
    const picture = rawTexture(source.original, size);
    return {
        data: source.data,
        map,
        picture,
        mapNode: textureBinding(map),
        pictureNode: textureBinding(picture),
        bytes: size * size * 8,
        dispose: () => {
            map.dispose();
            picture.dispose();
        },
    };
}

/** A page's table of looks: a row of `LOOK_TEXELS` texels a visitor. */
export interface SummerLooks {
    table: Float32Array;
    texture: THREE.DataTexture;
    node: ReturnType<typeof textureBinding>;
}

export function createSummerLooks(rows: number): SummerLooks {
    const table = new Float32Array(rows * LOOK_TEXELS * 4);
    const texture = new THREE.DataTexture(
        table,
        LOOK_TEXELS,
        rows,
        THREE.RGBAFormat,
        THREE.FloatType
    );
    texture.colorSpace = THREE.NoColorSpace;
    texture.minFilter = texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return { table, texture, node: textureBinding(texture) };
}

/** Give a visitor's row a kit's look. */
export function setSummerLook(looks: SummerLooks, row: number, kit: SummerKit) {
    writeSummerLook(kit, looks.table, row);
    looks.texture.needsUpdate = true;
}

/** A texel of a texture, by its whole-number place. */
function texel(
    node: ReturnType<typeof textureBinding>,
    x: ReturnType<typeof uint>,
    y: ReturnType<typeof uint>
) {
    const loaded = node.load(uvec2(x, y)) as unknown as ReturnType<
        typeof textureBinding
    >;
    // A place in texels: no UV transform, nothing to update each frame.
    loaded.updateMatrix = false;
    loaded.updateType = "none";
    return loaded;
}

/**
 * Make a crowd material (skinned already: configureCrowdSkinning) draw a
 * page of Summer-style visitors: each shows only their own pieces, and the
 * picture is painted from their row.
 */
export function configureSummerPaint(
    material: THREE.NodeMaterial,
    crowd: SummerCrowd,
    looks: SummerLooks
) {
    const { size } = crowd.data;
    const row = uint(attribute(SUMMER_LOOK_ATTRIBUTE, "float").add(0.5));
    const meta = () => texel(looks.node, uint(LOOK_META), row);
    const piece = attribute(SUMMER_PIECE_ATTRIBUTE, "float");
    // Pieces a visitor does not show are drawn as nothing: every corner
    // of their triangles at one point.
    const shown = floor(meta().x.div(exp2(piece))).mod(2);
    material.positionNode = select(
        shown.greaterThan(0.5),
        material.positionNode ?? positionLocal,
        vec3(0)
    );

    // The picture, painted.
    const printOn = meta().y.greaterThan(0.5);
    const at = uv().mul(size).sub(0.5);
    const base = floor(at);
    const corner = (dx: number, dy: number) => {
        // Wrapped, as the picture repeats.
        const x = uint(base.x.add(dx + size * 64).mod(size));
        const y = uint(base.y.add(dy + size * 64).mod(size));
        const kit = texel(crowd.mapNode, x, y);
        const own = texel(crowd.pictureNode, x, y).rgb;
        const slots = floor(kit.r.mul(255).add(0.5));
        const first = slots.mod(16);
        const second = floor(slots.div(16));
        const printed = first.sub(SLOT.PRINT).abs().lessThan(0.5);
        // Where the print is off, the tee as it is under it.
        const from = texel(
            looks.node,
            uint(select(printed, tslFloat(SLOT.TEE), first)),
            row
        );
        const to = texel(looks.node, uint(second), row);
        const by = kit.b.mul(2);
        const colour = mix(from.rgb, to.rgb, kit.g);
        const shaded = select(
            by.lessThanEqual(1),
            colour.mul(by),
            colour.add(vec3(255).sub(colour).mul(by.sub(1)))
        );
        const painted = floor(shaded.add(0.5)).div(255);
        const keep = kit.a
            .lessThan(0.5)
            .or(printed.and(printOn))
            .or(
                printed.not().and(from.a.lessThan(0.5)).and(to.a.lessThan(0.5))
            );
        return sRGBTransferEOTF(select(keep, own, painted));
    };
    const f = fract(at);
    const colour = mix(
        mix(corner(0, 0), corner(1, 0), f.x),
        mix(corner(0, 1), corner(1, 1), f.x),
        f.y
    );
    material.colorNode = vec4(colour, 1);
    const baseKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () =>
        `lobby-summer-family-v1-${size}-${baseKey()}`;
}
