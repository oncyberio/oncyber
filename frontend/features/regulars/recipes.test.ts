/** @jest-environment node */
import fs from "fs";
import vrms from "@components/_3DExhibit-v2/three/factory/player/vrms.json";
import { readGlb, REGULARS_FOLDER } from "./avatarFiles.jest";
import {
    isRegularFigure,
    isRegularRecipe,
    REGULAR_FILES,
    REGULAR_NAMES,
    REGULAR_ROLES,
    regularLookKey,
    regularLookOf,
    regularRecipe,
    regularUniform,
} from "./recipes";

const files = fs
    .readdirSync(REGULARS_FOLDER)
    .filter((file) => file.endsWith(".vrm"))
    .map((file) => file.slice(0, -4))
    .sort();

test("every avatar file of the Regulars has a look, and every look a file", () => {
    expect(Object.keys(REGULAR_FILES).sort()).toEqual(files);
    expect(files).toHaveLength(REGULAR_NAMES.length + REGULAR_ROLES.length + 1);
});

test("each file carries the very recipe this code draws it by", () => {
    for (const file of files) {
        const look = REGULAR_FILES[file];
        const { small, ...own } = readGlb(`${file}.vrm`).json.extras.regulars;
        expect(small).toBe(false);
        if (isRegularFigure(look)) {
            // A figure's shape is its own; only its name ties it to the file.
            expect(own.name).toBe(look.figure);
            continue;
        }
        expect(look).toEqual(own);
        expect(isRegularRecipe(look)).toBe(true);
    }
});

test("the avatar catalogue's Regulars are all looks the kit draws", () => {
    const listed = Object.values(
        vrms as Record<string, { url: string; urlCompressed?: string }>
    ).filter((avatar) => avatar.url.startsWith("/models/regulars/"));
    expect(listed.length).toBeGreaterThanOrEqual(REGULAR_NAMES.length);
    for (const avatar of listed) {
        expect(regularLookOf(avatar.url)).not.toBeNull();
        expect(regularLookOf(avatar.urlCompressed || avatar.url)).toBe(
            regularLookOf(avatar.url)
        );
    }
});

test("only the plain address of a Regular is its look", () => {
    expect(regularLookOf("/models/regulars/summer.vrm")).toBe(
        REGULAR_FILES.summer
    );
    expect(
        regularLookOf("https://oncyber.com/models/regulars/luna-boats.vrm")
    ).toBe(REGULAR_FILES["luna-boats"]);
    for (const other of [
        null,
        undefined,
        "",
        // A query or a fragment makes it a file like any other: this is how
        // a file and its look are put side by side.
        "/models/regulars/summer.vrm?file",
        "/models/regulars/summer.vrm#file",
        "https://oncyber.com/models/regulars/summer.vrm?v=2",
        "/models/regulars/kit.glb",
        "/models/regulars/nobody.vrm",
        "/models/summer.vrm",
        "not an address",
    ])
        expect(regularLookOf(other)).toBeNull();
});

test("equal looks share one key, whatever they are called", () => {
    const summer = regularRecipe("Summer");
    expect(regularLookKey({ ...summer, name: "Twin", skin: "F42A76" })).toBe(
        regularLookKey(summer)
    );
    // Fourteen files, fourteen different looks: a uniform is not Luna off duty.
    expect(new Set(Object.values(REGULAR_FILES).map(regularLookKey)).size).toBe(
        files.length
    );
    expect(regularLookKey(regularUniform("Boats"))).not.toBe(
        regularLookKey(regularRecipe("Luna"))
    );
});

test("a recipe outside the wardrobe is refused", () => {
    const summer = regularRecipe("Summer");
    expect(isRegularRecipe(summer)).toBe(true);
    for (const wrong of [
        null,
        {},
        { ...summer, head: 8 },
        { ...summer, top: -1 },
        { ...summer, shoe: 1.5 },
        { ...summer, skin: "#f42a76" },
        { ...summer, kicks: "red" },
        { ...summer, role: "Carousel" },
    ])
        expect(isRegularRecipe(wrong)).toBe(false);
    expect(() => regularRecipe("Nobody" as never)).toThrow();
    expect(() => regularUniform("Carousel" as never)).toThrow();
});
