import { existsSync } from "fs";
import { join } from "path";
import { menuIcon } from "./menuIcon";

test("a game's own actions get the picture their name says", () => {
    expect(menuIcon("Park map")).toBe("map");
    expect(menuIcon("Switch camera")).toBe("video");
    expect(menuIcon("Dance")).toBe("smile");
    expect(menuIcon("Save HDR frame")).toBe("download");
    expect(menuIcon("Something else")).toBe("play");
});

test("every picture is one the site has", () => {
    for (const label of [
        "map",
        "camera",
        "photo",
        "dance",
        "music",
        "sound",
        "save",
        "hide",
        "show",
        "restart",
        "scores",
        "help",
        "history",
        "x",
    ])
        expect(
            existsSync(
                join(__dirname, `../../../public/icons/${menuIcon(label)}.svg`)
            )
        ).toBe(true);
});
