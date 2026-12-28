// `npm pack` runs scripts/prepack.mjs, which copies what a game outside the
// repository needs into the package. It fails when a check script names a
// page file that cannot be copied alone, or imports something left behind:
// this test runs it, so that is found here and not at the next release.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("the package can be made: every file the check tool loads comes along", async (t) => {
    const out = mkdtempSync(join(tmpdir(), "oncyber-sdk-"));
    t.after(() => rmSync(out, { recursive: true, force: true }));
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
    assert.ok(existsSync(join(pkg, "lib/commerce/ledger.ts")));
    // The page's rules, in the folders the check tool reads them from.
    const page = join(out, "frontend/features/games");
    for (const file of [

        "contract/gameContract.ts",
        "contract/gameInput.ts",
        "health/gameDisabled.ts",
        "health/healthFindings.ts",
        "publish/networkPolicy.js",
        "townsfolk/npcRules.js",
        "room/gameParty.ts",
        "catalog.generated.ts",
    ])
        assert.ok(existsSync(join(page, file)), file);
    for (const file of [
        "styles/tokens/dock.ts",
        "styles/tokens/glass.ts",
        "public/icons/arrow-up.svg",
        "public/icons/run.svg",
    ])
        assert.ok(existsSync(join(out, "frontend", file)), file);
    // Ship the shared phone controls along with the figure's material.
    assert.deepEqual(readdirSync(join(out, "frontend/features/lobby")).sort(), [
        "touchPad.ts",
        "webgpu",
    ]);
    assert.deepEqual(readdirSync(join(out, "frontend/features")).sort(), [
        "games",
        "lobby",
        "procedural-avatar",
    ]);
    assert.deepEqual(readdirSync(join(out, "frontend/features/lobby/webgpu")), [
        "crowdMaterial.ts",
    ]);
    assert.deepEqual(readdirSync(join(out, "frontend/public/models")), [
        "figure_male.packed.vrm",
    ]);
    // Check the embedded license in the VRM's first GLB chunk before shipping it.
    const base = readFileSync(
        join(out, "frontend/public/models/figure_male.packed.vrm")
    );
    const gltf = JSON.parse(
        base.toString("utf8", 20, 20 + base.readUInt32LE(12))
    );
    assert.equal(gltf.extensions.VRM.meta.licenseName, "CC0");
    for (const topic of [
        "netbench",
        "procedural-avatars",
        "animated-crowds",
        "procedural-art",
    ])
        assert.ok(existsSync(join(out, "docs/games", topic + ".md")), topic);
    assert.ok(
        existsSync(
            join(out, "frontend/features/procedural-avatar/figure/index.ts")
        )
    );
    for (const part of ["games/runtime", "scripts/games", "docs/games"])
        assert.ok(existsSync(join(out, part)), part);
    assert.ok(existsSync(join(out, "docs/games/multiplayer.md")));
    assert.ok(existsSync(join(out, "docs/games/social-sdk.md")));
    assert.ok(existsSync(join(out, "games/runtime/bench/tune.ts")));
    assert.ok(existsSync(join(out, "games/runtime/src/inputSchedule.ts")));
    for (const name of [
        "mobileController",
        "mobileGlass",
        "mobileInput",
        "mobilePad",
        "mobileStyle",
        "touchPlay",
    ])
        assert.ok(
            existsSync(join(out, "games/runtime/src", name + ".ts")),
            name
        );
    assert.ok(!existsSync(join(out, "games/runtime/bench/kernels")));
    // Exercise the shipped helper and CLI rule outside the checkout.
    const moduleAt = (file) => import(pathToFileURL(join(out, file)).href);
    const { npc } = await moduleAt("games/runtime/src/townsfolk.ts");
    const { checkListing } = await moduleAt("scripts/games/listing.mjs");
    const marin = {
        id: "marin",
        name: "Marin",
        personality: "Friendly",
        knowledge: "The ferry leaves from the east pier.",
    };
    const errors = (npcs) =>
        checkListing({ npcs }).findings.filter((f) => f.code === "NPC_CAST");
    assert.deepEqual(errors([marin]), []);
    assert.equal(errors([marin, marin]).length, 1);
    const offers = [];
    const win = Object.assign(new EventTarget(), {
        location: new URL("https://example.org"),
        parent: { postMessage: (data) => offers.push(data) },
    });
    const guide = npc(marin, { window: win });
    guide.update({ distance: 2, facing: true, x: 0.5, y: 0.2 });
    guide.open();
    assert.equal(offers.at(-1).cast, "npc-marin");
    assert.equal(offers.at(-1).open, true);
    assert.equal(JSON.stringify(offers).includes("ferry"), false);
    guide.dispose();
    assert.equal(offers.at(-1).cast, "");
});

// Node strips the types of a checkout's TypeScript and refuses to under
// node_modules, so what works here can fail for everybody who installed it.
test("an installed package describes a release: its scripts read TypeScript there", (t) => {
    const tmp = mkdtempSync(join(tmpdir(), "oncyber-installed-"));
    t.after(() => rmSync(tmp, { recursive: true, force: true }));
    const installed = join(tmp, "node_modules/oncyber");
    execFileSync(process.execPath, [join(pkg, "scripts/prepack.mjs")], {
        env: { ...process.env, ONCYBER_SDK_OUT: join(installed, "sdk") },
        stdio: "ignore",
    });
    cpSync(join(pkg, "lib"), join(installed, "lib"), { recursive: true });
    cpSync(join(pkg, "package.json"), join(installed, "package.json"));
    mkdirSync(join(tmp, "dist"));
    writeFileSync(join(tmp, "dist/index.html"), "<!doctype html>");
    writeFileSync(
        join(tmp, "describe.mjs"),
        `import { readFileSync } from "node:fs";
        import { describeRelease } from "./node_modules/oncyber/lib/publish.mjs";
        const manifest = JSON.parse(readFileSync("./node_modules/oncyber/sdk/games/empty-space/game.json", "utf8"));
        const { release, entry } = await describeRelease({ id: "installed", out: process.cwd() + "/dist", manifest });
        console.log(JSON.stringify({ release, title: entry.title }));`
    );
    const said = JSON.parse(
        execFileSync(process.execPath, ["describe.mjs"], {
            cwd: tmp,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
        })
    );
    assert.match(said.release, /^[0-9a-f]{16}$/);
    assert.equal(said.title, "Empty Space");
});
