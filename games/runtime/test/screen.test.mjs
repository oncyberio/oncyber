import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SCREEN_PARTS, showOnScreen } from "../src/screen.ts";

const said = ({ embedded = true } = {}) => {
    const sent = [];
    const win = {
        location: new URL(
            "http://localhost:5173/#oncyber-page=https://example.com"
        ),
    };
    win.parent = embedded
        ? { postMessage: (data, origin) => sent.push([data, origin]) }
        : win;
    return { win, sent };
};

test("a game can show people but cannot pin Controls, even from older code", () => {
    const { win, sent } = said();
    showOnScreen(["people", "controls"], win);
    showOnScreen([], win);
    assert.deepEqual(sent, [
        [
            { type: "oncyber:game:screen", parts: ["people"] },
            "https://example.com",
        ],
        [{ type: "oncyber:game:screen", parts: [] }, "https://example.com"],
    ]);
});

test("on its own, a game has no page to ask", () => {
    const { win, sent } = said({ embedded: false });
    showOnScreen(["people"], win);
    assert.deepEqual(sent, []);
});

test("the page knows every part a game can ask for", () => {
    const page = readFileSync(
        new URL(
            "../../../frontend/features/oncyber-menu/onScreen.ts",
            import.meta.url
        ),
        "utf8"
    );
    for (const part of SCREEN_PARTS)
        assert.ok(page.includes(`"${part}"`), part);
});
