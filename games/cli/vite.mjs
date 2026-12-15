// The Vite settings of an Oncyber game:
//
//   // vite.config.js
//   import { oncyberGame } from "oncyber/vite";
//   export default oncyberGame();
//
// Bundle the SDK source used by the game. Pass extra Vite settings with
// oncyberGame({ plugins: [...] }).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SDK, sdk } from "./lib/paths.mjs";

// Use the same public surface as workspace imports. Vite applies the first
// matching rule, so exact subpaths take precedence over legacy wildcards.
const packages = [
    "runtime",
    "kits/avatar",
    "kits/locomotion",
    "kits/look",
    "kits/physics",
    "kits/ui",
].map((folder) => {
    const dir = sdk("games", folder);
    const { name, exports } = JSON.parse(
        readFileSync(join(dir, "package.json"), "utf8")
    );
    return { dir, name, exports };
});

const entries = packages.flatMap(({ dir, name, exports }) =>
    Object.entries(exports).map(([key, file]) => ({
        specifier: name + key.slice(1),
        replacement: join(dir, file),
    }))
);

// The package omits the lobby's motion clips. Advertise only the files
// that can actually be imported in this installation.
export const sdkImports = () =>
    entries
        .filter(({ replacement }) => existsSync(replacement))
        .map(({ specifier }) => specifier)
        .sort();

export const sdkAliases = () => [
    ...entries.map(({ specifier, replacement }) => ({
        find: new RegExp("^" + specifier.replaceAll(".", "\\.") + "$"),
        replacement,
    })),
    // Older games also import internal modules and assets by filename.
    {
        find: /^@oncyber\/game-runtime\/(.+)$/,
        replacement: sdk("games/runtime/src/$1.ts"),
    },
    { find: /^@oncyber\/game-ui\/(.*)$/, replacement: sdk("games/kits/ui/$1") },
    {
        find: /^@oncyber\/avatar-kit\/motion\/(.*)$/,
        replacement: sdk("games/kits/avatar/motion/$1"),
    },
];

const plain = (value) =>
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype;

/** `extra` over `base`: objects merge, lists join, anything else replaces. */
function merge(base, extra) {
    const merged = { ...base };
    for (const [key, value] of Object.entries(extra ?? {})) {
        const before = merged[key];
        merged[key] =
            Array.isArray(before) && Array.isArray(value)
                ? [...before, ...value]
                : plain(before) && plain(value)
                ? merge(before, value)
                : value;
    }
    return merged;
}

/** A game's Vite config. `extra` is added to it. */
export function oncyberGame(extra = {}) {
    const { alias, ...resolveExtra } = extra.resolve ?? {};
    // The game's own aliases first, in either of Vite's two forms.
    const own = Array.isArray(alias)
        ? alias
        : Object.entries(alias ?? {}).map(([find, replacement]) => ({
              find,
              replacement,
          }));
    return merge(
        {
            // Relative URLs: a release is loaded from an address of its own.
            base: "./",
            resolve: {
                alias: [...own, ...sdkAliases()],
                // The kits import three from the game's own node_modules.
                dedupe: ["three", "@pixiv/three-vrm"],
            },
            server: {
                fs: { allow: [process.cwd(), SDK] },
                // A game's page frames its dev server sandboxed, with an
                // opaque origin (`/games/<id>?dev=<port>`,
                // docs/games/live.md): its module requests say
                // `Origin: null`. Only that may read across origins.
                cors: { origin: "null" },
            },
            // The SDK is source the game bundles, not a dependency to
            // pre-bundle: an installed package sits under node_modules,
            // where the dev server would otherwise take it for one.
            optimizeDeps: {
                exclude: [
                    ...packages.map(({ name }) => name),
                    // Finds its wasm beside its own modules, which the dev
                    // server's pre-bundle would move away from it.
                    "tumble.js",
                ],
            },
            build: {
                outDir: "dist",
                emptyOutDir: true,
                assetsInlineLimit: 0,
                chunkSizeWarningLimit: 1400,
            },
        },
        { ...extra, resolve: resolveExtra }
    );
}

export default oncyberGame;
