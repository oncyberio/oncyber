/** @jest-environment node */
import fs from "fs";
import path from "path";
import { gameTokens } from "@styles/tokens";
import { aboveDockBottom } from "@features/content-host/experienceChrome";

const read = (...file: string[]) =>
    fs.readFileSync(path.join(__dirname, "..", ...file), "utf8");
const label = read("sound", "SoundHint.tsx");
const pointer = read("content-host", "PointerLockHint.tsx");
const shell = read("content-host", "ExperienceShell.tsx");

// Rayan, 2026-12-19: "mute sound should be right above the control panel".
// The label used to float 56 px higher, to clear a pointer prompt that is
// there for six seconds at most; the rest of the time it hung over nothing.
test("the sound label sits right above the dock, with nothing added to lift it", () => {
    const styles = label.slice(label.indexOf("const Prompt = styled.div`"));
    const bottoms = styles.match(/^\s*bottom: .*$/gm);
    expect(bottoms.map((line) => line.trim())).toEqual([
        "bottom: ${aboveDockBottom};",
    ]);
    // And that line is the dock's own: where its panels and notices sit.
    expect(label).toContain(
        'import { aboveDockBottom } from "@features/content-host/experienceChrome";'
    );
    expect(aboveDockBottom).toContain("82px");
});

test("a pointer prompt showing at the same moment stands on top of the label", () => {
    // The shell's rule, and the names it goes by on the three elements.
    const rule = shell.slice(
        shell.indexOf(
            '&:has([data-sound-hint]) [data-game-overlay="pointer-hint"]'
        )
    );
    expect(rule.slice(0, rule.indexOf("\n    }\n"))).toContain(
        '&:has([data-sound-hint]) [data-game-overlay="look-hint"] {\n' +
            "        bottom: calc(${aboveDockBottom} + ${SOUND_HINT_RISE}px);"
    );
    expect(label).toContain("data-sound-hint={state.kind}");
    expect(pointer).toContain('data-game-overlay="pointer-hint"');
    expect(pointer).toContain('data-game-overlay="look-hint"');
    // The pointer prompt sits on the same line when it is alone.
    expect(pointer).toContain(
        "bottom: max(82px, calc(env(safe-area-inset-bottom) + 74px));"
    );
    // It is lifted by the label's own height and a gap, from the tokens.
    expect(label).toContain(
        "export const SOUND_HINT_RISE = P.keySize + 2 * PAD + 8;"
    );
    expect(label).toContain("const PAD = 6;");
    expect(gameTokens.prompt.keySize + 2 * 6 + 8).toBe(46);
    // It glides there, and does not when motion is unwelcome.
    expect(pointer).toMatch(
        /transition: bottom \$\{baseTokens\.motion\.standard\}ms\s+\$\{baseTokens\.motion\.ease\};\s+@media \(prefers-reduced-motion: reduce\) \{\s+transition: none;/
    );
});
