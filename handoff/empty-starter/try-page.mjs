// Lists the starter at /games/empty-space on one branch's preview, so a
// person can open it. For a TEMP commit on that branch only, never for dev.
//
//   pnpm games:publish empty-space
//   node handoff/empty-starter/try-page.mjs <branch>
//   git add -f frontend/public/game-builds/empty-space
import { readFileSync, writeFileSync } from "node:fs";
import { catalogEntry, renderCatalog } from "../../scripts/games/listing.mjs";

const branch = process.argv[2];
if (!branch) throw new Error("try-page.mjs <branch>");
const at = (path) => new URL(`../../${path}`, import.meta.url);

const manifest = JSON.parse(
    readFileSync(at("games/empty-space/game.json"), "utf8")
);
const entry = {
    ...catalogEntry("empty-space", manifest),
    together: true,
    socialRoom: "oncyber-empty-space-social-v1",
};
writeFileSync(
    at("frontend/features/games/catalog.generated.ts"),
    renderCatalog({ games: { "empty-space": entry }, hash: "temp" })
);

// Previews only reach the shared rooms from the branches this list names.
const config = at("frontend/next.config.js");
const before = readFileSync(config, "utf8");
if (!before.includes(`"${branch}"`)) {
    const list = /(const ARENA_PREVIEW_BRANCHES = \[[\s\S]*?)(\n\];)/;
    if (!list.test(before)) throw new Error("ARENA_PREVIEW_BRANCHES moved");
    writeFileSync(config, before.replace(list, `$1\n    "${branch}",$2`));
}
