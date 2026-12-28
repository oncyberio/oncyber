// A game published before controllers gets them from `oncyber controller`.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { controllerCommand, planController } from "../lib/controller.mjs";
import { readAdvice } from "../lib/publish.mjs";

const old = () => ({
    name: "Kart Rally",
    listing: { tags: ["racing"] },
    devices: ["desktop"],
    runtime: {
        input: {
            accelerate: { keyboard: ["KeyW"] },
            brake: { keyboard: ["KeyS"] },
            left: { keyboard: ["KeyA"] },
            right: { keyboard: ["KeyD"] },
            drift: { keyboard: ["Space"], gamepad: "button-b" },
            zap: { keyboard: ["KeyF"] },
        },
    },
    extra: { kept: true },
});
const folder = (t, manifest) => {
    const dir = mkdtempSync(join(tmpdir(), "oncyber-controller-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, "game.json"), JSON.stringify(manifest, null, 2));
    return dir;
};

test("prints a layout and who to ask, and changes nothing without --write", async (t) => {
    const dir = folder(t, old());
    const before = readFileSync(join(dir, "game.json"), "utf8");
    const lines = [];
    const code = await controllerCommand({ dir, manifest: old() }, {}, (line) =>
        lines.push(line)
    );
    assert.equal(code, 0);
    const text = lines.join("\n");
    assert.match(text, /Racing/);
    assert.match(text, /Ask the game's developer.*zap/);
    assert.equal(readFileSync(join(dir, "game.json"), "utf8"), before);
});

test("--write adds the buttons, keeps the rest, and a second run has nothing to do", async (t) => {
    const dir = folder(t, old());
    await controllerCommand(
        { dir, manifest: old() },
        { write: true },
        () => {}
    );
    const text = readFileSync(join(dir, "game.json"), "utf8");
    const next = JSON.parse(text);
    assert.match(text, /^  "name"/m, "keeps the file's own indent");
    assert.deepEqual(next.devices, ["desktop", "gamepad"]);
    assert.equal(next.runtime.input.accelerate.gamepad, "right-trigger");
    assert.deepEqual(next.runtime.input.drift, old().runtime.input.drift);
    assert.deepEqual(next.runtime.input.left.keyboard, ["KeyA"]);
    assert.deepEqual(next.extra, { kept: true });
    assert.equal((await planController(next)).changed, false);
});

test("an unknown kind names the ones there are", async () => {
    await assert.rejects(planController(old(), "golf"), /racing/);
});

test("publish repeats the check's controller advice", (t) => {
    const dir = folder(t, {});
    const note = { code: "CONTROLLER_MISSING", message: "none" };
    writeFileSync(
        join(dir, "check.json"),
        JSON.stringify({ devices: { notes: [note, { code: "DEVICE_CODE" }] } })
    );
    assert.deepEqual(readAdvice({ reports: dir }), [note]);
});
