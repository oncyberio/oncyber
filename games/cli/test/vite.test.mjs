// The Vite settings a game gets from `oncyber/vite`: every SDK name a game
// imports is mapped to a file that exists.
import assert from "node:assert/strict";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { MAPS_FOLDER, keepMaps, oncyberGame, sdkAliases } from "../vite.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function mapped(name) {
    for (const { find, replacement } of sdkAliases())
        if (find.test(name)) return name.replace(find, replacement);
    return null;
}

test("every SDK import of the starters and the rounds example resolves", () => {
    const names = new Set(
        [
            "games/empty-space/src",
            "games/cli/starter/experience/src",
            "docs/games/examples/rounds/src",
        ].flatMap((folder) =>
            readdirSync(join(repo, folder)).flatMap((file) =>
                [
                    ...readFileSync(join(repo, folder, file), "utf8").matchAll(
                        /["'](@oncyber\/[^"']+)["']/g
                    ),
                ].map((match) => match[1])
            )
        )
    );
    assert.ok(names.size >= 15);
    for (const name of names) {
        const path = mapped(name);
        assert.ok(path && existsSync(path), `${name} -> ${path}`);
    }
});

test("the names whose file is spelled differently, and the kits", () => {
    for (const [name, file] of [
        ["@oncyber/game-runtime", "games/runtime/src/index.ts"],
        [
            "@oncyber/game-runtime/keys-browser",
            "games/runtime/src/keysBrowser.ts",
        ],
        [
            "@oncyber/game-runtime/device-controls",
            "games/runtime/src/deviceControls.ts",
        ],
        [
            "@oncyber/game-runtime/device-check",
            "games/runtime/src/deviceCheck.ts",
        ],
        ["@oncyber/game-runtime/page", "games/runtime/src/page.ts"],
        ["@oncyber/avatar-kit", "games/kits/avatar/src/index.ts"],
        ["@oncyber/avatar-kit/page", "games/kits/avatar/src/page.ts"],
        ["@oncyber/kit-locomotion", "games/kits/locomotion/src/index.ts"],
        ["@oncyber/game-ui", "games/kits/ui/src/index.ts"],
        ["@oncyber/game-ui/oncyber-ui.css", "games/kits/ui/oncyber-ui.css"],
        [
            "@oncyber/figure",
            "frontend/features/procedural-avatar/figure/index.ts",
        ],
    ])
        assert.equal(mapped(name), join(repo, file), name);
    assert.equal(mapped("three"), null);
});

test("a game's config: relative URLs, ./dist, and the game's own settings added", () => {
    const config = oncyberGame();
    assert.equal(config.base, "./");
    assert.equal(config.build.outDir, "dist");
    assert.equal(config.build.assetsInlineLimit, 0);
    assert.deepEqual(config.resolve.dedupe, ["three", "@pixiv/three-vrm"]);
    // The SDK is bundled as source, never pre-bundled as a dependency.
    assert.ok(config.optimizeDeps.exclude.includes("@oncyber/game-runtime"));
    const plugin = { name: "mine" };
    const own = oncyberGame({
        plugins: [plugin],
        resolve: { alias: { "@": "/src" }, dedupe: ["lil-gui"] },
        build: { sourcemap: true },
        server: { port: 5000 },
    });
    assert.equal(own.plugins.at(-1), plugin);
    assert.deepEqual(own.resolve.alias[0], { find: "@", replacement: "/src" });
    assert.equal(own.resolve.alias.length, sdkAliases().length + 1);
    assert.deepEqual(own.resolve.dedupe, [
        "three",
        "@pixiv/three-vrm",
        "lil-gui",
    ]);
    assert.equal(own.build.outDir, "dist");
    assert.equal(own.build.sourcemap, true);
    assert.equal(own.server.port, 5000);
    assert.ok(own.server.fs.allow.length >= 2);
});

test("a build keeps its source maps for the check, outside the build", () => {
    const config = oncyberGame();
    // The bundle does not point to its map, and the map is moved away.
    assert.equal(config.build.sourcemap, "hidden");
    assert.deepEqual(
        config.plugins.map((plugin) => plugin.name),
        [
            "oncyber:keep-maps",
            "oncyber:guest-avatar",
            "oncyber:textures",
            "oncyber:models",
        ]
    );
    // models: false keeps a build's model files as they are.
    assert.deepEqual(
        oncyberGame({ models: false }).plugins.map((plugin) => plugin.name),
        ["oncyber:keep-maps", "oncyber:guest-avatar", "oncyber:textures"]
    );
    // The game's own plugins are added after it.
    assert.deepEqual(
        oncyberGame({ plugins: [{ name: "mine" }] }).plugins.map(
            (plugin) => plugin.name
        ),
        [
            "oncyber:keep-maps",
            "oncyber:guest-avatar",
            "oncyber:textures",
            "oncyber:models",
            "mine",
        ]
    );

    const root = mkdtempSync(join(tmpdir(), "oncyber-maps-"));
    try {
        const dist = join(root, "dist");
        const built = () => {
            mkdirSync(join(dist, "assets"), { recursive: true });
            writeFileSync(join(dist, "index.html"), "<html>");
            writeFileSync(join(dist, "assets/index-a.js"), "code");
            writeFileSync(join(dist, "assets/index-a.js.map"), "{}");
        };
        const plugin = keepMaps();
        built();
        // A map left by the build before this one names a file that is gone.
        mkdirSync(join(root, MAPS_FOLDER, "assets"), { recursive: true });
        writeFileSync(join(root, MAPS_FOLDER, "assets/old.js.map"), "{}");
        plugin.configResolved({ root, build: { sourcemap: "hidden" } });
        plugin.writeBundle({ dir: dist });
        assert.deepEqual(readdirSync(join(dist, "assets")), ["index-a.js"]);
        assert.deepEqual(readdirSync(join(root, MAPS_FOLDER, "assets")), [
            "index-a.js.map",
        ]);
        // A game that asked for source maps its own way keeps them where
        // Vite wrote them.
        rmSync(join(root, MAPS_FOLDER), { recursive: true });
        built();
        const own = keepMaps();
        own.configResolved({ root, build: { sourcemap: true } });
        own.writeBundle({ dir: dist });
        assert.ok(existsSync(join(dist, "assets/index-a.js.map")));
        assert.equal(existsSync(join(root, MAPS_FOLDER)), false);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("every name an SDK package exports resolves to a file", async () => {
    const { SDK_PACKAGES } = await import("../vite.mjs");
    let count = 0;
    for (const [name, folder] of SDK_PACKAGES) {
        const { exports = {} } = JSON.parse(
            readFileSync(join(repo, folder, "package.json"), "utf8")
        );
        for (const [path, target] of Object.entries(exports)) {
            if (typeof target !== "string") continue;
            const imported = name + path.slice(1);
            const file = mapped(imported);
            assert.ok(file && existsSync(file), `${imported} -> ${file}`);
            count++;
        }
    }
    assert.ok(count >= 40, `only ${count} exports`);
});

test("every SDK import the guide and the docs show resolves", () => {
    const pages = [
        join(repo, "games/llms.txt"),
        ...readdirSync(join(repo, "docs/games"))
            .filter((file) => file.endsWith(".md"))
            .map((file) => join(repo, "docs/games", file)),
    ];
    const names = new Set(
        pages.flatMap((page) =>
            [
                ...readFileSync(page, "utf8").matchAll(
                    /from\s+["'](@oncyber\/[^"']+)["']|import\s+["'](@oncyber\/[^"']+)["']/g
                ),
            ].map((match) => (match[1] ?? match[2]).split("?")[0])
        )
    );
    assert.ok(names.size >= 15, `only ${names.size} imports`);
    for (const name of names) {
        const file = mapped(name);
        assert.ok(file && existsSync(file), `${name} -> ${file}`);
    }
});

test("the art examples build together and ship only the credited base model", async (t) => {
    const { build } = await import("vite");
    const root = mkdtempSync(join(tmpdir(), "oncyber-art-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const examples = (topic) => {
        const page = readFileSync(
            join(repo, "docs/games", topic + ".md"),
            "utf8"
        );
        return [...page.matchAll(/\x60{3}js\n([\s\S]*?)\x60{3}/g)].map(
            ([, js]) => js
        );
    };
    const [guide, greeter] = examples("procedural-avatars");
    const [fans] = examples("animated-crowds");
    const [lamps] = examples("procedural-art");
    const input = [];
    for (const [name, js] of Object.entries({ guide, greeter, fans, lamps })) {
        const file = join(root, name + ".js");
        writeFileSync(file, js);
        input.push(file);
    }
    const { output } = await build(
        oncyberGame({
            root,
            configFile: false,
            logLevel: "silent",
            build: {
                write: false,
                minify: false,
                sourcemap: false,
                rollupOptions: {
                    input,
                    preserveEntrySignatures: "strict",
                    // The starter supplies these. This test runs with only the CLI installed.
                    external: [/^three($|\/)/, /^@pixiv\//],
                },
            },
        })
    );
    const assets = output.filter((part) => part.type === "asset");
    assert.equal(assets.length, 1);
    assert.match(
        assets[0].fileName,
        /^assets\/figure_male\.packed-[\w-]+\.vrm$/
    );
    assert.ok(!output.some((part) => /makeWorker/.test(part.fileName)));
});

test("a build is quiet about a name a kit has a fallback for, and about nothing else", async (t) => {
    const { build, createLogger } = await import("vite");
    const root = mkdtempSync(join(tmpdir(), "oncyber-warnings-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const write = (path, lines) => {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), lines.join("\n"));
    };
    write("three.js", ["export class PostProcessing {}"]);
    write("sdk/games/kits/look/src/webgpu.js", [
        'import * as THREE from "../../../../../three.js";',
        "export const known = THREE.RenderPipeline ?? THREE.PostProcessing;",
        "export const gone = THREE.NoLongerThere;",
    ]);
    write("main.js", [
        'import * as THREE from "./three.js";',
        'import { gone, known } from "./sdk/games/kits/look/src/webgpu.js";',
        "console.log(gone, known, THREE.RenderPipeline);",
    ]);
    const shown = [];
    const customLogger = createLogger("silent");
    customLogger.warn = (message) => shown.push(message);
    await build(
        oncyberGame({
            root,
            configFile: false,
            customLogger,
            build: {
                write: false,
                rollupOptions: { input: join(root, "main.js") },
            },
        })
    );
    const missing = shown.flatMap((message) => [
        ...message.matchAll(/"(\w+)" is not exported by .* by "([^"]+)"/g),
    ]);
    assert.deepEqual(
        missing.map(([, name, file]) => [name, file.split("/").pop()]).sort(),
        [
            ["NoLongerThere", "webgpu.js"],
            ["RenderPipeline", "main.js"],
        ]
    );
});
