// Build just the SDK test fixture. No publisher, upload or deployed game.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
const root = new URL("../../", import.meta.url);
const out = new URL("frontend/public/game-builds/lemonade-test/", root);
const fixture = new URL("scripts/games/fixtures/lemonade/", root);
await mkdir(out, { recursive: true });
for (const file of ["index.html", "game.json"])
    await copyFile(new URL(file, fixture), new URL(file, out));
await copyFile(
    new URL("games/kits/ui/oncyber-ui.css", root),
    new URL("ui.css", out)
);
await writeFile(
    new URL("credits.json", out),
    JSON.stringify({ version: 1, own: 1, credits: [] })
);
await writeFile(
    new URL("release.json", out),
    JSON.stringify({ version: 1, release: "lemonade-test" })
);
for (const name of [
    "page",
    "pageOrigin",
    "contract",
    "roster",
    "keys",
    "keysBrowser",
    "commerce",
    "storefront",
    "counter",
]) {
    const src =
        name === "counter" ? fixture : new URL("games/runtime/src/", root);
    const source = await readFile(new URL(name + ".ts", src), "utf8");
    const js = stripTypeScriptTypes(source)
        .replace('"@oncyber/game-runtime/keys-browser"', '"./keysBrowser.js"')
        .replace(/"@oncyber\/game-runtime\/(\w+)"/g, '"./$1.js"')
        .replaceAll('.ts"', '.js"');
    await writeFile(new URL(name + ".js", out), js);
}
console.log(
    "Run NEXT_PUBLIC_GAME_COMMERCE=moderato pnpm dev:local and open /dev/lemonade"
);
