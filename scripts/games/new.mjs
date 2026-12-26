#!/usr/bin/env node
// Create a game in this repository from Empty Space, with a brief to write.
//
//   node scripts/games/new.mjs <id> [--name "Display Name"]
//
// Empty Space (games/empty-space) is a grid floor under a black sky where
// people walk around as their avatars and see each other. It is the same
// template `oncyber new` starts a game outside the repository from
// (games/cli/lib/starter.mjs), so both ways in begin on the same code.
//
// Writes games/<id>/ (a copy of games/empty-space, renamed) with
// games/<id>/BRIEF.md from games/BRIEF.md, and a listing whose entry goes
// into the generated catalog (frontend/features/games/catalog.generated.ts,
// docs/games/listing.md). The copy works as it is, and fails
// `pnpm games:check <id>` on its brief until that is written: that is the
// starting line, not a bug.
import {
    cpSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
    CATALOG_PATH,
    SLUGS_PATH,
    buildCatalog,
    readManifests,
    renderCatalog,
    renderSlugs,
    reservedSiteLinks,
} from "./listing.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** The template, and how it names itself in its own files. */
const TEMPLATE_ID = "empty-space";
const TEMPLATE_NAME = "Empty Space";
const SKIP = new Set([
    "node_modules",
    ".check",
    ".oncyber",
    ".device.log",
    "dist",
    // What a build of the template was made from (build-record.mjs).
    "build.json",
    "README.md",
    "BRIEF.md",
]);
const TEXT = /\.(js|mjs|ts|json|html|css|md)$/;

function swap(text, from, to, path) {
    if (!text.includes(from))
        throw new Error(
            `${path}: expected to find ${JSON.stringify(from)}; it changed`
        );
    return text.split(from).join(to);
}

function walk(dir, base = dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (SKIP.has(entry.name)) return [];
        const path = join(dir, entry.name);
        return entry.isDirectory()
            ? walk(path, base)
            : [relative(base, path).split("\\").join("/")];
    });
}

export function createGame({ root = repo, id, name = id }) {
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(id ?? ""))
        throw new Error(
            "the id is 2 to 32 lowercase letters, digits or dashes, starting with a letter"
        );
    if (/["\\<>&`$\n\r]/.test(name) || !name.trim())
        throw new Error("the name is plain text");
    const template = join(root, "games", TEMPLATE_ID);
    const target = join(root, "games", id);
    const catalog = join(root, CATALOG_PATH);
    if (existsSync(target)) throw new Error(`games/${id} already exists`);
    if (
        existsSync(catalog) &&
        new RegExp(`\\bid"?: "${id}"`).test(readFileSync(catalog, "utf8"))
    )
        throw new Error(`${id} is already in the catalog`);
    if (!existsSync(join(template, "game.json")))
        throw new Error(`games/${TEMPLATE_ID} (the template) is missing`);

    // Every file speaks as the new game: its id (the build folder, the
    // package name, its saved data) and its name (titles and labels).
    const rename = (text) =>
        text.split(TEMPLATE_ID).join(id).split(TEMPLATE_NAME).join(name);
    const at = (file) => join(target, file);
    for (const path of walk(template)) {
        mkdirSync(dirname(at(path)), { recursive: true });
        if (TEXT.test(path))
            writeFileSync(
                at(path),
                rename(readFileSync(join(template, path), "utf8"))
            );
        else cpSync(join(template, path), at(path));
    }

    const manifest = JSON.parse(readFileSync(at("game.json"), "utf8"));
    writeFileSync(
        at("game.json"),
        JSON.stringify(
            {
                ...manifest,
                name,
                // The card is the new game's own, and the check takes its
                // thumbnail (docs/games/listing.md).
                listing: {
                    tagline: "a new game",
                    description: `${name}: a new game made from the starter. Say here what the player does.`,
                    // As many as the template's formats seat, until the
                    // game has formats of its own.
                    players: manifest.listing.players,
                    tags: ["new"],
                },
            },
            null,
            4
        ) + "\n"
    );
    writeFileSync(
        at("BRIEF.md"),
        swap(
            readFileSync(join(root, "games/BRIEF.md"), "utf8"),
            "TODO game name",
            name,
            "games/BRIEF.md"
        )
    );
    writeFileSync(
        at("README.md"),
        `# ${name}\n\nCreated with \`pnpm games:new ${id}\` from ${TEMPLATE_NAME}, the starter. Start with [BRIEF.md](BRIEF.md);\nthe rules are in [docs/games/good-game.md](../../docs/games/good-game.md) and the SDK's guide is [games/llms.txt](../llms.txt).\n\n` +
            "```sh\nnpm ci\nnpm run dev                 # standalone, with live reload\n" +
            `pnpm games:publish ${id}    # from the repository root: build, check, release\n\`\`\`\n`
    );
    // The site's catalog is generated from the manifests.
    const built = buildCatalog(readManifests(root), {
        reserved: reservedSiteLinks(root),
    });
    writeFileSync(catalog, renderCatalog(built));
    writeFileSync(join(root, SLUGS_PATH), renderSlugs(built));
    return { target, files: ["BRIEF.md", "game.json"] };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [id, ...rest] = process.argv.slice(2);
    const flag = rest.indexOf("--name");
    try {
        createGame({ id, name: flag >= 0 ? rest[flag + 1] ?? "" : id });
    } catch (error) {
        console.error(
            `games: ${error.message}\nusage: pnpm games:new <id> [--name "Display Name"]`
        );
        process.exit(1);
    }
    console.log(`games/${id} created: an empty space, where people walk around and see
each other. Next:
  0. Read games/llms.txt: what is required, what is optional, and the helper
     for each.
  1. Fill in games/${id}/BRIEF.md before writing code.
  2. npm --prefix games/${id} ci, then build the game: src/world.js (what people
     see), src/rules.js (where they may walk, and your rules), src/game.js (what
     happens) and an interface of its own (src/ui.html, src/ui.css, src/ui.js).
     For rounds, scores and a winner: docs/games/rounds.md.
  3. Keep game.json saying what is true (format, party, input, saved, credits),
     bot.json playing the game and scenario.json asserting on it. After changing
     "saved", run node scripts/games/saved-data.mjs sync.
  4. pnpm games:publish ${id} until it passes; that is done (docs/games/good-game.md).`);
}
