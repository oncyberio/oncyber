/** @jest-environment node */
import { readGlb, readPng, readSheet } from "./avatarFiles.jest";
import { REGULAR_SHADE_ONE, regularDyes, regularTone } from "./dyes";
import {
    isRegularsKit,
    packRegularLook,
    REGULAR_LOOK_CHOICES,
    REGULAR_LOOK_TEXELS,
    REGULAR_NOTHING,
    REGULAR_RAMP,
    regularChoices,
    regularHeight,
    regularParts,
    regularRampShade,
    type RegularsKit,
} from "./kit";
import {
    isRegularFigure,
    REGULAR_FILES,
    REGULAR_ROLES,
    regularRecipe,
    regularUniform,
    type RegularRecipe,
} from "./recipes";

const file = readGlb("kit.glb");
const primitive = file.json.meshes[0].primitives[0];
const kit: RegularsKit = primitive.extras.regulars;
const shape = {
    position: file.array(primitive.attributes.POSITION),
    normal: file.array(primitive.attributes.NORMAL),
    sheet: file.array(primitive.attributes.TEXCOORD_0),
    joints: file.array(primitive.attributes.JOINTS_0),
    weights: file.array(primitive.attributes.WEIGHTS_0),
    part: file.array(primitive.attributes._PART),
    indices: file.array(primitive.indices),
};
const recipes = Object.entries(REGULAR_FILES).filter(
    (entry): entry is [string, RegularRecipe] => !isRegularFigure(entry[1])
);

/** An avatar file's own mesh, as the kit's is read above. */
function meshOf(name: string) {
    const avatar = readGlb(`${name}.vrm`);
    const own = avatar.json.meshes[0].primitives[0];
    return {
        avatar,
        bounds: avatar.json.accessors[own.attributes.POSITION],
        position: avatar.array(own.attributes.POSITION),
        normal: avatar.array(own.attributes.NORMAL),
        sheet: avatar.array(own.attributes.TEXCOORD_0),
        joints: avatar.array(own.attributes.JOINTS_0),
        weights: avatar.array(own.attributes.WEIGHTS_0),
        indices: avatar.array(own.indices),
    };
}

test("the kit on disk is one this code draws, and every vertex knows its part", () => {
    expect(isRegularsKit(kit)).toBe(true);
    expect(isRegularsKit({ ...kit, kit: 2 })).toBe(false);
    expect(isRegularsKit({ ...kit, slots: ["head"] })).toBe(false);
    expect(isRegularsKit(null)).toBe(false);
    let vertices = 0;
    let indices = 0;
    let wrong = 0;
    for (const part of kit.parts) {
        // Parts lie one after another, with no vertex or triangle left over.
        expect(part.vertices[0]).toBe(vertices);
        expect(part.indices[0]).toBe(indices);
        for (let k = 0; k < part.vertices[1]; k++, vertices++)
            if (
                shape.part[vertices * 4] !== part.slot ||
                shape.part[vertices * 4 + 1] !== part.variant
            )
                wrong++;
        for (let k = 0; k < part.indices[1]; k++, indices++) {
            const index = shape.indices[indices] - part.vertices[0];
            if (index < 0 || index >= part.vertices[1]) wrong++;
        }
    }
    expect(wrong).toBe(0);
    expect(vertices).toBe(shape.position.length / 3);
    expect(indices).toBe(shape.indices.length);
});

test("every avatar file's shape is exactly its look's parts from the kit", () => {
    const problems: string[] = [];
    expect(recipes).toHaveLength(13);
    for (const [name, recipe] of recipes) {
        const want = meshOf(name);
        const worn = regularParts(regularChoices(recipe, kit), kit);
        let v = 0;
        let i = 0;
        let same =
            want.position.length / 3 ===
                worn.reduce((n, part) => n + part.vertices[1], 0) &&
            want.indices.length ===
                worn.reduce((n, part) => n + part.indices[1], 0);
        for (const part of worn) {
            if (!same) break;
            for (let k = 0; k < part.indices[1]; k++, i++)
                same &&=
                    want.indices[i] ===
                    shape.indices[part.indices[0] + k] - part.vertices[0] + v;
            for (let k = 0; k < part.vertices[1]; k++, v++) {
                const from = part.vertices[0] + k;
                for (let axis = 0; axis < 3; axis++)
                    same &&=
                        want.position[v * 3 + axis] ===
                            shape.position[from * 3 + axis] &&
                        Object.is(
                            want.normal[v * 3 + axis],
                            shape.normal[from * 3 + axis]
                        );
                for (let axis = 0; axis < 2; axis++)
                    same &&=
                        want.sheet[v * 2 + axis] ===
                        shape.sheet[from * 2 + axis];
                for (let bone = 0; bone < 4; bone++)
                    same &&=
                        want.joints[v * 4 + bone] ===
                            shape.joints[from * 4 + bone] &&
                        want.weights[v * 4 + bone] ===
                            shape.weights[from * 4 + bone];
            }
        }
        if (!same) problems.push(name);
    }
    expect(problems).toEqual([]);
});

test("every avatar file's colours are its look's dyes under the shared fabric", async () => {
    const fabric = await readSheet("fabric.ktx2");
    const prints = await readSheet("prints.ktx2");
    const { width, height, printHeight } = kit.sheet;
    const shirt = kit.dyes.indexOf("shirt");
    const problems: string[] = [];
    for (const [name, recipe] of recipes) {
        const { avatar } = meshOf(name);
        const atlas = readPng(avatar.image(0));
        expect([atlas.width, atlas.height]).toEqual([width, height]);
        const dyes = regularDyes(recipe);
        // The colour of each dye under each of the fabric's 256 shades.
        const folded = dyes.map((dye) => {
            const colours = new Uint8Array(256 * 3);
            for (let shade = 0; shade < 256; shade++)
                regularTone(dye, shade / REGULAR_SHADE_ONE).forEach(
                    (value, channel) =>
                        (colours[shade * 3 + channel] = Math.round(value))
                );
            return colours;
        });
        const print = recipe.role
            ? REGULAR_ROLES.indexOf(recipe.role) * printHeight
            : -1;
        let worst = 0;
        let compared = 0;
        for (const part of regularParts(regularChoices(recipe, kit), kit))
            for (const panel of part.panels) {
                const [left, top, wide, tall] = panel.at;
                const cellX = (panel.cell % kit.sheet.columns) * width;
                const cellY =
                    Math.floor(panel.cell / kit.sheet.columns) * height;
                for (let y = top; y < top + tall; y++)
                    for (let x = left; x < left + wide; x++) {
                        // A uniform's print: another dye over the shirt.
                        const printed =
                            print >= 0 && panel.dye === shirt && y < printHeight
                                ? prints.data[(print + y) * width + x]
                                : 0;
                        const colours = folded[printed || panel.dye];
                        const shade =
                            fabric.data[(cellY + y) * fabric.width + cellX + x];
                        compared++;
                        for (let channel = 0; channel < 3; channel++)
                            worst = Math.max(
                                worst,
                                Math.abs(
                                    atlas.pixels[
                                        (y * width + x) * 3 + channel
                                    ] - colours[shade * 3 + channel]
                                )
                            );
                    }
            }
        // The ramp flat surfaces point into: four rows per dye.
        for (let row = 0; row < REGULAR_RAMP.rows; row++)
            for (let x = 0; x < REGULAR_RAMP.width; x++) {
                const colour = regularTone(dyes[row >> 2], regularRampShade(x));
                const y = height - REGULAR_RAMP.rows + row;
                for (let channel = 0; channel < 3; channel++)
                    worst = Math.max(
                        worst,
                        Math.abs(
                            atlas.pixels[(y * width + x) * 3 + channel] -
                                Math.round(colour[channel])
                        )
                    );
            }
        if (worst) problems.push(`${name}: off by up to ${worst}`);
        // Most of a sheet is fabric: a look that compared little is a bug.
        if (compared < 300_000)
            problems.push(`${name}: only ${compared} texels compared`);
    }
    expect(problems).toEqual([]);
});

test("a figure is carried whole: Pip's part is his file's own mesh", () => {
    const choices = regularChoices(REGULAR_FILES.pip, kit);
    const none = REGULAR_NOTHING;
    expect(choices).toEqual([none, none, none, none, none, 0, kit.figures.Pip]);
    const [part, ...others] = regularParts(choices, kit);
    expect(others).toEqual([]);
    const want = meshOf("pip");
    expect(part.vertices[1]).toBe(want.position.length / 3);
    expect(part.indices[1]).toBe(want.indices.length);
    let same = true;
    for (let k = 0; k < want.position.length; k++)
        same &&= want.position[k] === shape.position[part.vertices[0] * 3 + k];
    for (let k = 0; k < want.sheet.length; k++)
        same &&= want.sheet[k] === shape.sheet[part.vertices[0] * 2 + k];
    for (let k = 0; k < want.indices.length; k++)
        same &&=
            want.indices[k] ===
            shape.indices[part.indices[0] + k] - part.vertices[0];
    expect(same).toBe(true);
    // Every vertex of a figure reads the painted sheet, never a dye.
    for (let k = 0; k < part.vertices[1]; k++)
        same &&= shape.part[(part.vertices[0] + k) * 4 + 2] === kit.painted;
    expect(same).toBe(true);
    expect(regularChoices({ figure: "Nobody" }, kit)).toBeNull();
});

test("each look stands as tall as its own file", () => {
    for (const [name, look] of Object.entries(REGULAR_FILES)) {
        const { bounds } = meshOf(name);
        const body = regularHeight(regularChoices(look, kit), kit);
        expect(body.low).toBe(bounds.min[1]);
        expect(body.high).toBe(bounds.max[1]);
        expect(body.height).toBe(bounds.max[1] - bounds.min[1]);
    }
    // Not everyone is the same height, which is why each is sized alone.
    const heights = Object.values(REGULAR_FILES).map(
        (look) => regularHeight(regularChoices(look, kit), kit).height
    );
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.1);
});

test("a look packs into one row: sixteen dyes, then what it wears", () => {
    const summer = regularRecipe("Summer");
    const row = packRegularLook(summer, kit);
    expect(row).toHaveLength(REGULAR_LOOK_TEXELS * 4);
    regularDyes(summer).forEach((dye, index) =>
        expect([...row.subarray(index * 4, index * 4 + 4)]).toEqual(dye)
    );
    const worn = (packed: Uint8Array) =>
        kit.slots.map((_, slot) => packed[(REGULAR_LOOK_CHOICES + slot) * 4]);
    expect(worn(row)).toEqual([0, 2, 3, 3, 3, 0, 0]);
    expect(worn(packRegularLook(regularUniform("Entrance"), kit))).toEqual([
        0, 7, 1, 1, 2, 1, 0,
    ]);
    const pip = packRegularLook(REGULAR_FILES.pip, kit);
    expect(worn(pip)).toEqual([255, 255, 255, 255, 255, 0, 1]);
    expect([...pip.subarray(0, REGULAR_LOOK_CHOICES * 4)]).toEqual(
        new Array(REGULAR_LOOK_CHOICES * 4).fill(0)
    );
    expect(packRegularLook({ figure: "Nobody" }, kit)).toBeNull();
});

test("the shade ramp runs evenly from 0 to its top and stops at its ends", () => {
    expect(regularRampShade(0)).toBe(0);
    expect(regularRampShade(REGULAR_RAMP.width - 1)).toBe(REGULAR_RAMP.top);
    expect(regularRampShade(47.5)).toBeCloseTo(REGULAR_RAMP.top / 2, 12);
    expect(regularRampShade(-3)).toBe(0);
    expect(regularRampShade(500)).toBe(REGULAR_RAMP.top);
});
