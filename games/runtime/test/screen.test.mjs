import assert from "node:assert/strict";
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

test("the SDK forwards all supported parts to a host that implements screen", () => {
    const { win, sent } = said();
    showOnScreen([...SCREEN_PARTS, "unknown"], win);
    assert.deepEqual(sent[0][0].parts, ["people", "party", "settings", "account"]);
});
