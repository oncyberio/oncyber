// Build once per site deploy. No creator input or generated code ever runs
// here. Web publishing adds one validated plan.json to the checked shell.
import { execFileSync } from "node:child_process";
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    renameSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { build } from "vite";
import tempo from "../../features/games/commerce/mainnet/builderOrigin.js";
import { createStarter } from "../../../games/cli/lib/starter.mjs";
import { describeRelease } from "../../../games/cli/lib/publish.mjs";
import { oncyberGame } from "../../../games/cli/vite.mjs";
import { checkCredits } from "../../../scripts/games/credits.mjs";
import { networkStage } from "../../../scripts/games/networkCheck.mjs";
import { starter } from "../../features/world-builder/plan.ts";

const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(here, "../..");
const cli = resolve(app, "../games/cli");
const id = "oncyber-builder";
const json = (data) => JSON.stringify(data, null, 4) + "\n";
const parse = (path) => JSON.parse(readFileSync(path, "utf8"));

/** Ship the exact SDK this shell used, including the check tool. A published
 * package can lag this checkout. Use only the SDK's release file list. */
function packSDK(folder) {
    const pkg = parse(join(cli, "package.json"));
    const output = join(folder, "package");
    mkdirSync(output);
    for (const file of [...pkg.files, "package.json"]) {
        if (file !== "sdk")
            cpSync(join(cli, file), join(output, file), { recursive: true });
    }
    execFileSync(process.execPath, [join(cli, "scripts/prepack.mjs")], {
        env: { ...process.env, ONCYBER_SDK_OUT: join(output, "sdk") },
    });
    execFileSync("npm", ["pack", "--ignore-scripts", "--silent"], {
        cwd: output,
    });
    const packed = join(folder, "oncyber-sdk.tgz");
    renameSync(join(output, `oncyber-${pkg.version}.tgz`), packed);
    return packed;
}

/** Only the place, the interface and the brief change. All visits use the
 * SDK starter's own bridge, input, avatar and multiplayer lifecycle. */
function template(target) {
    const { files } = createStarter({
        target,
        id,
        name: "Shared World",
        experience: true,
        pkg: "file:oncyber-sdk.tgz",
    });
    const read = (file) => readFileSync(join(target, file), "utf8");
    const write = (file, value) => writeFileSync(join(target, file), value);
    const sculpture = "public/models/sculpture.glb";
    rmSync(join(target, sculpture));
    const manifest = parse(join(target, "game.json"));
    manifest.listing.tagline = "A place to explore together";
    manifest.listing.description =
        "Meet friends by the entrance and follow the paths through this shared world. Walk, run or jump as your Oncyber avatar.";
    manifest.listing.tags = ["hangout", "social", "explore"];
    manifest.page.crowdLabel = "visiting";
    Object.assign(manifest.party, {
        shared: "Everyone walks in the same world and sees nearby visitors.",
        late: "A new visitor arrives at the entrance.",
        extra: "Everyone can walk together at any time.",
    });
    manifest.runtime.assets = ["plan.json"];
    manifest.credits = manifest.credits.filter((c) => c.origin !== "own");
    manifest.credits.push({ origin: "own", files: ["plan.json"] });
    write("game.json", json(manifest));
    const pkg = parse(join(target, "package.json"));
    pkg.devDependencies.playwright = "1.63.0";
    write("package.json", json(pkg));
    for (const file of [
        "BRIEF.md",
        "README.md",
        "src/world.js",
        "src/ui.js",
        "src/ui.css",
    ])
        cpSync(join(here, file.replace("src/", "")), join(target, file));
    for (const file of ["plan.ts", "scene.ts"]) {
        cpSync(
            join(app, "features/world-builder", file),
            join(target, "src", file)
        );
        files.push("src/" + file);
    }
    write("public/plan.json", json(starter("carnival")));
    const scenario = parse(join(target, "scenario.json"));
    scenario.steps = scenario.steps.filter((step) => step.key !== "sculpture");
    for (const key of ["worldReady", "onPath"])
        scenario.steps.push({ type: "assert", key, equals: true });
    write("scenario.json", json(scenario));
    const bot = parse(join(target, "bot.json"));
    bot.play[bot.play.length - 1].expect = {
        screen: "arrival",
        worldReady: true,
        walked: true,
        onPath: true,
    };
    write("bot.json", json(bot));
    return {
        manifest,
        files: Object.fromEntries(
            files
                .filter((file) => file !== sculpture)
                .map((file) => [file, read(file)])
        ),
    };
}

// Reuse dev-commerce's isolated, locked toolkit. The site uses viem 1,
// while the Tempo popup uses viem 2. Don't pass app credentials to npm.
function prepareCheckout() {
    const local = join(app, ".env.local");
    const origin =
        process.env.WORLD_BUILDER_TEMPO_ORIGIN ??
        (existsSync(local) &&
            parseEnv(readFileSync(local, "utf8")).WORLD_BUILDER_TEMPO_ORIGIN);
    if (!tempo.builderOrigin(origin)) return;
    const kit = join(app, "features/games/commerce/mainnet/sdk");
    execFileSync(
        "npm",
        [
            "ci",
            "--prefix",
            kit,
            "--omit=dev",
            "--legacy-peer-deps",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
        ],
        {
            cwd: kit,
            stdio: "inherit",
            env: {
                PATH: process.env.PATH,
                HOME: process.env.HOME,
                npm_config_cache: process.env.npm_config_cache,
                CI: "1",
            },
        }
    );
}

async function prepare() {
    prepareCheckout();
    const out = join(app, "public/world-builder");
    const scratch = mkdtempSync(join(app, ".builder-"));
    const project = join(scratch, id);
    try {
        const { manifest, files } = template(project);
        const tarball = packSDK(scratch);
        const dist = join(project, "dist");
        await build(
            oncyberGame({
                root: project,
                // The SDK uses its own pinned three release. The site's native
                // galleries use a separate WebGPU fork.
                resolve: { alias: { three: "three-sdk" } },
                logLevel: "error",
                configFile: false,
            })
        );
        process.env.ONCYBER_GAME_DIR = project;
        process.env.ONCYBER_GAME_OUT = dist;
        const findings = [
            ...networkStage(manifest, dist).findings(),
            ...(await checkCredits(id)).findings,
        ];
        if (findings.length) throw new Error(JSON.stringify(findings));
        const release = await describeRelease({ id, out: dist, manifest });
        // Never deploy the test scene or source maps at the preview path.
        const reusable = release.files.filter(
            (file) => file.path !== "plan.json"
        );
        mkdirSync(out, { recursive: true });
        const assets = join(out, "release");
        rmSync(assets, { recursive: true, force: true });
        for (const { path } of reusable) {
            const destination = join(assets, path);
            mkdirSync(dirname(destination), { recursive: true });
            cpSync(join(dist, path), destination);
        }
        cpSync(tarball, join(out, "oncyber-sdk.tgz"));
        writeFileSync(
            join(out, "release.json"),
            json({
                manifest,
                entry: release.entry,
                files: reusable,
            })
        );
        writeFileSync(join(out, "template.json"), json(files));
        if (process.argv.includes("--check")) {
            // Exercise a pristine export with its own SDK, exactly as a
            // creator would. CI provides the browser separately.
            cpSync(tarball, join(project, "oncyber-sdk.tgz"));
            execFileSync(
                "npm",
                ["install", "--include=dev", "--no-audit", "--no-fund"],
                {
                    cwd: project,
                    stdio: "inherit",
                }
            );
            execFileSync("npm", ["run", "check", "--", "--no-build"], {
                cwd: project,
                stdio: "inherit",
            });
        }
    } finally {
        rmSync(scratch, { recursive: true, force: true });
    }
}
await prepare();
