import { spaceKind } from "./spaceKind";

test("a space is a hangout by its room or its tag, else a gallery", () => {
    expect(spaceKind({ room: "loft" })).toBe("hangout");
    expect(spaceKind({ room: "white-cube" })).toBe("gallery");
    expect(spaceKind({ room: "white-cube", tags: ["hangout"] })).toBe(
        "hangout"
    );
    // An older space says nothing of either, or something else entirely.
    expect(spaceKind({})).toBe("gallery");
    expect(spaceKind({ room: 4, tags: "hangout" })).toBe("gallery");
    expect(spaceKind(undefined)).toBe("gallery");
});
