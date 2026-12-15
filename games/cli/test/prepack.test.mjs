// `npm pack` runs scripts/prepack.mjs, which copies what a game outside the
// repository needs into the package. It fails when a check script names a
// page file that cannot be copied alone, or imports something left behind:
// this test runs it, so that is found here and not at the next release.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("the package can be made: every file the check tool loads comes along", (t) => {
    const base = mkdtempSync(join(tmpdir(), "oncyber-sdk-"));
    const installed = join(base, "node_modules/oncyber");
    const out = join(installed, "sdk");
    t.after(() => rmSync(base, { recursive: true, force: true }));
    const said = execFileSync(
        process.execPath,
        [join(pkg, "scripts/prepack.mjs")],
        {
            env: { ...process.env, ONCYBER_SDK_OUT: out },
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
        }
    );
    assert.match(said, /wrote sdk\/ \(\d+ page files/);
    // The page's rules, in the folders the check tool reads them from.
    const page = join(out, "frontend/features/games");
    for (const file of [
        "contract/gameContract.ts",
        "contract/gameInput.ts",
        "health/gameDisabled.ts",
        "publish/networkPolicy.js",
        "room/gameParty.ts",
        "catalog.generated.ts",
    ])
        assert.ok(existsSync(join(page, file)), file);
    // Nothing else of the site is in the package.
    assert.deepEqual(readdirSync(join(out, "frontend/features")), ["games"]);
    for (const part of [
        "games/runtime/src/commerce.ts",
        "games/runtime/src/storefront.ts",
        "scripts/games",
        "docs/games/commerce.md",
    ])
        assert.ok(existsSync(join(out, part)), part);
    assert.equal(existsSync(join(out, "scripts/games/lemonade.mjs")), false);

    // Loading from a checkout masks Node's ban on stripping types under
    // node_modules. Exercise the public API from a real package location.
    for (const file of ["package.json", "lib", "bin", "starter", "vite.mjs"])
        cpSync(join(pkg, file), join(installed, file), { recursive: true });
    const run = (args, cwd = base) =>
        execFileSync(process.execPath, args, { cwd, encoding: "utf8" });
    run([
        "--input-type=module",
        "-e",
        `
        import assert from "node:assert/strict";
        import { existsSync, mkdirSync, writeFileSync } from "node:fs";
        import { createStarter, describeRelease, readProject } from "oncyber";
        import { sdkAliases } from "oncyber/vite";
        createStarter({target:"sky-run",id:"sky-run"});
        const project = readProject("sky-run");
        const commerce = {recipient:"0x"+"7".repeat(40),products:{ice:{name:"Ice",cents:2}}};
        project.manifest.commerce = commerce;
        writeFileSync("sky-run/game.json", JSON.stringify(project.manifest));
        mkdirSync(project.out);
        writeFileSync("sky-run/dist/index.html", "<p>Game</p>");
        assert.deepEqual((await describeRelease(project)).entry.commerce, commerce);
        for (const {replacement} of sdkAliases()) {
            // The repository's motion clips have no redistribution licence.
            if (!replacement.includes("$1") && !replacement.includes("/motion/"))
                assert.ok(existsSync(replacement),replacement);
        }
    `,
    ]);
    const index = JSON.parse(
        run([join(installed, "bin/oncyber.mjs"), "docs", "--json"])
    );
    assert.match(index.version, /^\d+\./);
    assert.ok(index.imports.includes("@oncyber/game-runtime/commerce"));
    assert.ok(index.imports.includes("@oncyber/kit-look/three"));
    assert.ok(!index.imports.some((name) => name.includes("/motion/")));
    assert.equal(index.topics.recipes, "docs/games/recipes.md");
    assert.match(index.commands.check, /--quick/);
    const result = run(
        [join(installed, "bin/oncyber.mjs"), "check", "--quick", "--json"],
        join(base, "sky-run")
    );
    assert.equal(JSON.parse(result).status, "passed");
});
