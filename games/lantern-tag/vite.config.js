import { defineConfig } from "vite";
import { sdkAliases } from "../cli/vite.mjs";

// Share the installed SDK's import names. The repository serves the
// checked build from its own static folder.
export default defineConfig({
    base: "./",
    resolve: {
        alias: sdkAliases(),
        dedupe: ["three", "@pixiv/three-vrm"],
    },
    server: { fs: { allow: [".."] } },
    build: {
        outDir: "../../frontend/public/game-builds/lantern-tag",
        emptyOutDir: true,
        assetsInlineLimit: 0,
        chunkSizeWarningLimit: 1400,
    },
});
