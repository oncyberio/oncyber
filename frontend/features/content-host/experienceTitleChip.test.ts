/** @jest-environment node */
import fs from "fs";
import path from "path";
import { lobbyTokens } from "@styles/tokens/lobby";

const shell = fs.readFileSync(
    path.join(__dirname, "ExperienceShell.tsx"),
    "utf8"
);

/** Every top-level rule of the shell's styles written for one selector. */
function rules(selector: string) {
    const found: string[] = [];
    const opening = `\n    ${selector} {\n`;
    for (
        let start = shell.indexOf(opening);
        start > -1;
        start = shell.indexOf(opening, start + 1)
    )
        found.push(shell.slice(start, shell.indexOf("\n    }\n", start)));
    expect(found.length).toBeGreaterThan(0);
    return found;
}
const rule = (selector: string) => rules(selector).join("\n");

// Rayan, 2026-12-19: the name and the count stood straight on the world with
// a dark shadow behind the letters, which smeared over a bright park and made
// them hard to read. They sit on a chip in the back button's material instead.
test("the place's name sits on a chip in the back button's material", () => {
    const title = rule(".experience-title");
    for (const declaration of [
        "background: ${lobbyTokens.control.background};",
        "border: 1px solid ${lobbyTokens.control.border};",
        "border-radius: ${lobbyTokens.control.radius}px;",
        "min-height: ${lobbyTokens.control.size}px;",
    ])
        expect(title).toContain(declaration);
});

test("no shadow stands in for the chip behind the place's name", () => {
    expect(rule(".experience-title")).not.toContain("text-shadow");
    expect(rule(".experience-title small")).not.toContain("text-shadow");
    expect(rule(".experience-title .presence-status")).not.toContain(
        "text-shadow"
    );
    // The token that carried that shadow is gone, so nothing can take it up.
    expect(lobbyTokens.header).not.toHaveProperty("textShadow");
});

test("a chip with more than two lines keeps room inside and grows downwards", () => {
    expect(
        rule(".experience-title:has(.presence-reason, .presence-action)")
    ).toMatch(/padding-top: \d+px;\s+padding-bottom: \d+px;/);
    expect(rule(".experience-place")).toContain("align-items: flex-start;");
});
