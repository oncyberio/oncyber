/**
 * How a Regular is drawn from the kit, as shader nodes.
 *
 * Two pieces, used by whatever draws the kit's mesh with instances:
 *
 * - `regularWorn`, for the vertex stage: whether this vertex belongs to a
 *   part the instance's look wears. Where the kit's whole mesh is drawn
 *   for every look, the caller folds the vertices that are not worn to one
 *   point, so their triangles vanish. A mesh cut to one look (`wear.ts`)
 *   has nothing to fold and does not ask.
 * - `regularColor`, for the fragment stage: the colour of the surface.
 *   No avatar has a picture of its own: a dyed surface is its look's dye
 *   under the shade of the shared fabric sheet, exactly the rule the avatar
 *   files were painted with (`regularTone`), and a figure reads its
 *   painted sheet.
 *
 * Both read the look from one row of the looks texture (see `looks.ts`),
 * so the only thing an instance carries is the number of its row.
 */
import {
    Fn,
    If,
    attribute,
    // Imported under another name: `float` is a reserved word to the
    // site's compiler, which drops the import.
    float as tslFloat,
    mix,
    sRGBTransferEOTF,
    select,
    step,
    texture,
    uint,
    uv,
    uvec2,
    varying,
    vec2,
    vec3,
} from "three/tsl";
import { REGULAR_SHADE_ONE } from "./dyes";
import {
    REGULAR_LOOK_CHOICES,
    REGULAR_RAMP,
    REGULAR_SLOTS,
    type RegularsKit,
} from "./kit";

type TextureNode = ReturnType<typeof texture>;
type Node = ReturnType<typeof tslFloat>;

export interface RegularsSheetNodes {
    /** One row per look: sixteen dyes, then the choices. */
    looks: TextureNode;
    /** The grey fabric sheet, one cell per cut. */
    fabric: TextureNode;
    /** Per uniform, the dye that replaces the shirt's where it is not 0. */
    prints: TextureNode;
    /** The painted sheet of the kit's figures. */
    paint: TextureNode;
}

/** One texel by its whole-number address: no filtering, no UV transform. */
function texel(node: TextureNode, x: unknown, y: unknown) {
    const loaded = node.load(
        uvec2(x as never, y as never)
    ) as unknown as TextureNode;
    loaded.updateMatrix = false;
    loaded.updateType = "none";
    return loaded;
}

/** The kit's tag on each vertex: slot, choice, dye, fabric cell. */
const part = () => attribute("_part", "uvec4");

/**
 * Whether the vertex is part of what the look in `row` wears. Use in the
 * vertex stage.
 */
export function regularWorn(looks: TextureNode, row: Node) {
    const tag = part();
    const choice = texel(
        looks,
        uint(REGULAR_LOOK_CHOICES).add(tag.x),
        uint(row)
    ).x.mul(255);
    return choice.sub(tslFloat(tag.y)).abs().lessThan(0.5);
}

/**
 * The page's colour rule (`regularTone`), then sRGB to linear: one dye
 * (colour and strength, each 0 to 1) under a shade.
 */
const tone = Fn(([dye, shade]: [Node, Node]) => {
    const t = shade.sub(0.27).clamp(0, 1);
    const flame = vec3(
        t.mul(50).add(237),
        t.mul(154).add(48),
        t.mul(t).mul(57).add(27)
    ).div(255);
    const s = shade.sub(1).mul(dye.w).add(1);
    const low = s.min(1);
    const toned = dye.xyz
        .mul(low)
        .add(
            dye.xyz
                .mul(0.79)
                .add(50 / 255)
                .mul(s.sub(1).max(0))
        )
        .add(vec3(7 / 255, 7 / 255, 13 / 255).mul(low.oneMinus()));
    return sRGBTransferEOTF(
        select(dye.w.lessThan(0.5 / 255), flame, toned).min(1)
    );
});

/**
 * The linear colour of the surface, for the look in `row`. Use as a
 * material's colour; the vertex stage must have run `regularWorn`'s
 * attribute on the same geometry.
 */
export function regularColor(
    sheets: RegularsSheetNodes,
    row: Node,
    kit: Pick<RegularsKit, "sheet" | "painted">
) {
    const { width, height, printHeight } = kit.sheet;
    const tag = part();
    // A triangle never mixes dyes or cells, and a look is one instance, so
    // these arrive whole; rounding undoes what interpolation may add.
    const info = varying(vec3(tslFloat(tag.z), tslFloat(tag.w), row));
    return Fn(() => {
        const dye = info.x.round();
        const cell = info.y.round();
        const look = uint(info.z.round());
        const sheet = uv();
        // Sampled outside any branch: it is the one filtered across sizes.
        const painted = sheets.paint.sample(sheet).xyz;
        // The avatar files clamp at their sheet's edge; a cell does too.
        const size = vec2(width, height);
        const edge = vec2(0.5).div(size);
        const inside = sheet.clamp(edge, vec2(1).sub(edge));
        const corner = vec2(cell.mod(2), cell.div(2).floor());
        const folds = sheets.fabric
            .sample(inside.add(corner).mul(0.5))
            .x.mul(255 / REGULAR_SHADE_ONE);
        // Where on the sheet, in texels measured to texel centres.
        const at = sheet.mul(size).sub(0.5);
        // A flat surface points into the shade ramp, which is a straight
        // line: read it as one instead of through the sheet's 8 bits.
        const last = REGULAR_RAMP.width - 1;
        const shade = select(
            at.y
                .greaterThan(height - REGULAR_RAMP.rows - 0.5)
                .and(at.x.lessThan(last + 0.5)),
            at.x.clamp(0, last).mul(REGULAR_RAMP.top / last),
            folds
        );
        const dyed = (index: Node) =>
            tone(texel(sheets.looks, index, look), shade);
        const colour = dyed(uint(dye)).toVar();
        // A uniform's print: over the shirt, another dye per texel. The
        // files hold it painted and filtered, so blend the four texels'
        // finished colours to keep its edges as soft as theirs.
        const role = texel(
            sheets.looks,
            uint(REGULAR_LOOK_CHOICES + REGULAR_SLOTS.indexOf("role")),
            look
        )
            .x.mul(255)
            .round();
        If(
            role
                .greaterThan(0.5)
                .and(dye.sub(7).abs().lessThan(0.5))
                .and(at.y.lessThan(printHeight - 0.5)),
            () => {
                const base = at.floor();
                const blend = at.sub(base);
                const first = role.sub(1).mul(printHeight);
                const tap = (dx: number, dy: number) => {
                    const x = base.x.add(dx).clamp(0, width - 1);
                    const y = base.y.add(dy).clamp(0, printHeight - 1);
                    const printed = texel(
                        sheets.prints,
                        uint(x),
                        uint(y.add(first))
                    )
                        .x.mul(255)
                        .round();
                    return dyed(
                        uint(select(printed.greaterThan(0.5), printed, 7))
                    );
                };
                colour.assign(
                    mix(
                        mix(tap(0, 0), tap(1, 0), blend.x),
                        mix(tap(0, 1), tap(1, 1), blend.x),
                        blend.y
                    )
                );
            }
        );
        return mix(colour, painted, step(kit.painted - 0.5, dye));
    })();
}
