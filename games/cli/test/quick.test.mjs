import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createStarter, parseArgs } from "../lib/index.mjs";
import { topics } from "../lib/docs.mjs";

const bin = fileURLToPath(new URL("../bin/oncyber.mjs", import.meta.url));
const run = (cwd) => {
    const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [bin, "check", "--quick", "--json"],
        { cwd, encoding: "utf8" }
    );
    assert.ok(stdout, stderr);
    const result = JSON.parse(stdout);
    assert.equal(status, result.status === "passed" ? 0 : 1);
    for (const item of [...result.findings, ...result.warnings])
        assert.ok(topics()[item.topic], item.topic);
    return result;
};

test("quick checks work before install, aggregate findings and leave no release evidence", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "oncyber-quick-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const target = join(dir, "sky-run");
    createStarter({ target, id: "sky-run" });
    const ok = run(target);
    assert.equal(ok.status, "passed", JSON.stringify(ok.findings));
    assert.equal(ok.id, "sky-run");
    const path = join(target, "game.json");
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    manifest.commerce = {
        recipient: "0x" + "7".repeat(40),
        products: { lemonade: { name: "Lemonade", cents: 0.02 } },
    };
    delete manifest.network;
    writeFileSync(path, JSON.stringify(manifest));
    writeFileSync(join(target, "bot.json"), "broken");
    const failed = run(target);
    assert.equal(failed.status, "failed");
    const price = failed.findings.find((f) => f.topic === "commerce");
    assert.equal(price.path, "commerce.products.lemonade.cents");
    assert.match(price.message, /commerce\.products\.lemonade\.cents.*1.*100/);
    for (const code of ["NETWORK_DECLARATION", "BOT_INVALID"])
        assert.ok(
            failed.findings.some((f) => f.code === code),
            code
        );
    writeFileSync(path, "{");
    assert.equal(run(target).findings[0].code, "PROJECT_INVALID");
    writeFileSync(path, "null");
    assert.equal(run(target).findings[0].code, "MANIFEST_INVALID");
    for (const file of [".check", ".oncyber", "dist", "node_modules"])
        assert.ok(!existsSync(join(target, file)), file);
});

test("quick checks cannot be confused with browser runs", () => {
    for (const flag of ["--video", "--headed", "--thumbnail", "--no-build"])
        assert.throws(() => parseArgs(["check", "--quick", flag]), /browser/);
    assert.throws(() => parseArgs(["check", "--json"]), /quick/);
});
