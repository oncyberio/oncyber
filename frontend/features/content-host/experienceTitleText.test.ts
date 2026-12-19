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

// Rayan, 2026-12-19: the name and the count had a dark shadow behind the
// letters, which smeared over a bright park and made them hard to read.
// A chip behind them was more than the interface needs: "Just leave it text
// on the bg direct its fine for the ui".
test("the place's name stands straight on the world, with no shadow", () => {
    for (const selector of [
        ".experience-title",
        ".experience-title small",
        ".experience-title .presence-status",
    ])
        expect(rule(selector)).not.toContain("text-shadow");
    // The token that carried that shadow is gone, so nothing can take it up.
    expect(lobbyTokens.header).not.toHaveProperty("textShadow");
});

test("nothing is drawn behind the place's name", () => {
    const title = rule(".experience-title");
    expect(title).not.toMatch(/\bbackground(-color)?:/);
    expect(title).not.toMatch(/\bborder(-radius)?:/);
    expect(title).not.toContain("box-shadow");
});
