// Clone only game inputs into a NEW directory. Never copy .env, state,
// deployment files or auth. Link existing packages without installing them.
import { cp, copyFile, mkdir, readdir, symlink } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { includeRuntime } from "./runtime.mjs";
if (![4, 5].includes(process.argv.length))
    throw new Error(
        "Expected game source, new sibling directory and optional test source"
    );
const input = resolve(process.argv[2]),
    output = resolve(process.argv[3]);
if (!relative(input, output).startsWith(".." + sep))
    throw new Error("Choose a new directory outside the game");
await mkdir(output);
await mkdir(join(output, "oncyber"));
for (const dir of [
    "src",
    "art",
    "oncyber/src",
    "oncyber/assets",
    "oncyber/public",
    "oncyber/live",
])
    await cp(join(input, dir), join(output, dir), {
        recursive: true,
        // The embedded preview uses Oncyber's fitted avatars for every activity.
        // Leave the standalone renderer's painted character out of this copy.
        filter: (path) =>
            !path.split(sep).at(-1).startsWith(".") &&
            path !== join(input, "src/guest.ts") &&
            path !== join(input, "src/localRider.ts"),
    });
for (const file of [
    "package.json",
    "tsconfig.json",
    "oncyber/package.json",
    "oncyber/game.json",
    "oncyber/index.html",
    "oncyber/vite.config.js",
    "oncyber/assets.mjs",
    "oncyber/credits.json",
    "oncyber/bot.json",
    "oncyber/scenario.json",
])
    await copyFile(join(input, file), join(output, file));
await mkdir(join(output, "tests"));
for (const name of [
    "canRound",
    "galleryReader",
    "galleryScores",
    "batonPointer",
    "conductStage",
]) {
    const file = "tests/" + name + ".test.ts";
    await copyFile(join(process.argv[4] ?? input, file), join(output, file));
}
for (const name of [
    "luna-luna.patch",
    "bottle.patch",
    "profile.patch",
    "gardens.patch",
    "park-avatars.patch",
    "mixer.patch",
]) {
    const patch = fileURLToPath(new URL("./" + name, import.meta.url));
    execFileSync("git", ["apply", "--no-index", patch], {
        cwd: output,
        stdio: "inherit",
    });
}
await includeRuntime(join(output, "oncyber"));
for (const dir of ["node_modules", "oncyber/node_modules"]) {
    await mkdir(join(output, dir));
    for (const dep of await readdir(join(input, dir)))
        if (!dep.startsWith("."))
            await symlink(join(input, dir, dep), join(output, dir, dep));
}
