/** @jest-environment node */
import fs from "fs";
import path from "path";
import { gameTokens, lobbyTokens } from "@styles/tokens";
import {
    aboveDockBottom,
    dockLabelGap,
    dockLabelRise,
} from "@features/content-host/experienceChrome";

const read = (...file: string[]) =>
    fs.readFileSync(path.join(__dirname, "..", ...file), "utf8");
const flat = (text: string) => text.replace(/\s+/g, " ");
const label = read("sound", "SoundHint.tsx");
const pointer = read("content-host", "PointerLockHint.tsx");
const shell = read("content-host", "ExperienceShell.tsx");
const chrome = read("content-host", "experienceChrome.ts");
const gamePage = read("games", "GamePage.tsx");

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

// Rayan, 2026-12-19: "the M sound off / on should be the tooltip when you
// hover over the mic icon that gets open not a separate thing". Where the
// dock has the sound button, the label is that button's own tooltip.
// (How it behaves: content-host/ExperienceShell.sound.test.tsx.)
test("the sound button's tooltip opens by itself, and the small label is not mounted beside it", () => {
    const styles = flat(shell);
    // Open for as long as the store holds it: no hover animation ends it.
    const open =
        ".experience-dock-item[data-sound-hint] .experience-tooltip { animation: none; opacity: 1; visibility: visible;";
    // The hover rule weighs the same, so the later one wins: after it.
    const hover =
        ".experience-dock-item:has(:focus-visible) .experience-tooltip {";
    // Under an open panel no label shows, this one included: before it.
    const panel =
        '.experience-dock:has([aria-expanded="true"]) .experience-tooltip {';
    for (const rule of [hover, open, panel]) expect(styles).toContain(rule);
    expect(styles.indexOf(open)).toBeGreaterThan(styles.indexOf(hover));
    expect(styles.indexOf(panel)).toBeGreaterThan(styles.indexOf(open));
    // No M key on a touch screen: it stays closed there, as the label did.
    expect(styles.slice(styles.indexOf(open))).toMatch(
        /^[^}]*@media \(hover: none\) and \(pointer: coarse\) \{ display: none; \}/
    );

    // One or the other, never both: the small label only where no dock
    // button carries the sound key.
    expect(shell.match(/<SoundHint \/>/g)).toHaveLength(1);
    expect(flat(shell)).toMatch(
        /\{soundAction \? \(.*?role="status".*?\) : \( <SoundHint \/> \)\}/
    );
    expect(shell).toContain(
        "actions.find((action) => action.reservedKey === MUTE_SOUND_KEY)"
    );
    // The game page's sound button is the one that carries it.
    expect(gamePage).toMatch(
        /id: "sound",[^}]*reservedKey: MUTE_SOUND_KEY,[^}]*onClick/
    );
});

test("a pointer prompt stands on top of the button's label too, by that label's reach", () => {
    expect(flat(shell)).toContain(
        '&:has(.experience-dock-item[data-sound-hint]) [data-game-overlay="pointer-hint"], ' +
            '&:has(.experience-dock-item[data-sound-hint]) [data-game-overlay="look-hint"] { ' +
            "bottom: calc(${aboveDockBottom} + ${dockLabelRise}px); }"
    );
    // The numbers the reach is made of, where they are set.
    const dock = shell.slice(shell.indexOf("    .experience-dock {"));
    expect(dock.slice(0, dock.indexOf("}"))).toContain(
        "bottom: max(20px, calc(env(safe-area-inset-bottom) + 8px));"
    );
    expect(shell).toContain("bottom: calc(100% + ${dockLabelGap}px);");
    const chip = chrome.slice(
        chrome.indexOf("export const experienceDockLabel = css`")
    );
    expect(chip).toContain("padding: 5px 10px;");
    expect(chip).toContain("border: 1px solid");
    expect(chip).toContain("line-height: 16px;");
    const labelHeight = 16 + 2 * 5 + 2 * 1;
    const labelTop = 20 + lobbyTokens.control.size + dockLabelGap + labelHeight;
    expect(labelTop).toBe(100);
    // The prompt's line is 82 px up; lifted, it clears the label by 8 px.
    expect(aboveDockBottom).toContain("max(82px,");
    expect(82 + dockLabelRise - labelTop).toBe(8);
    expect(dockLabelRise).toBe(26);
    // With a home bar the dock and the line rise together: still clear.
    expect(74 + dockLabelRise - (8 + 40 + dockLabelGap + labelHeight)).toBe(12);
});

// Rayan, 2026-12-20: "add M inside a round circle (like we did before it
// was cool)". The key is the round disc of the prompts over a world, set
// into the label's round end.
test("the key disc sits inside the label without making it taller", () => {
    const styles = flat(shell);
    expect(styles).toContain(
        ".experience-tooltip-key { display: inline-grid; place-items: center; vertical-align: top; box-sizing: border-box; " +
            "width: ${gameTokens.key.size}px; height: ${gameTokens.key.size}px; margin: -2px 7px -2px -7px; border-radius: 50%; " +
            "background: ${gameTokens.prompt.keyFill}; box-shadow: inset 0 0 0 1.5px ${gameTokens.prompt.keyRing};"
    );
    // It reaches 2 px past the label's 16 px line above and below, so the
    // line, and the label's 28 px, stay as they are.
    expect(gameTokens.key.size - 2 * 2).toBe(16);
    // And 7 px into the 10 px of padding: with the border, as far from the
    // label's left edge as from its top and bottom.
    expect(10 - 7 + 1).toBe((28 - gameTokens.key.size) / 2);
    // Drawn only for a key of Oncyber's own, ahead of the words.
    expect(styles).toMatch(
        /\{action\.reservedKey && \( <span className="experience-tooltip-key"> \{shortcutKey\(action\.reservedKey\)\} <\/span> \)\} \{soundStateWords\(saidOn\(action\)\) \?\? action\.label\}/
    );
});
