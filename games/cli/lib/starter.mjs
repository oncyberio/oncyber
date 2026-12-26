// The starter `oncyber new` writes: Empty Space (games/empty-space in the
// repository), renamed. A grid floor under a black sky where people walk
// around as their avatars and see each other, which passes every check as
// it is. The template has one source, that folder. Only the few files a
// game outside the repository needs differently are kept here, in starter/,
// and starter/experience/ holds what `--experience` lays over the template:
// a furnished place, a rooftop at sunset.
import {
    cpSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { PACKAGE, PACKED, sdk } from "./paths.mjs";
import { idProblem } from "./project.mjs";

/** The contract's id (docs/games/publishing.md), starting with a letter. */
export const STARTER_ID = /^[a-z][a-z0-9-]{2,31}$/;
/**
 * The site a new game's commands talk to, written into its package.json
 * (auth.mjs `projectSite`): Oncyber itself.
 */
export const STARTER_SITE = "oncyber";
const TEMPLATE_ID = "empty-space";
const TEMPLATE_NAME = "Empty Space";

/** Not copied: installed and generated files, and what starter/ replaces. */
const SKIP = new Set([
    "node_modules",
    ".check",
    ".oncyber",
    ".device.log",
    "dist",
    // What the template's committed build was made from: the repository's
    // own record (scripts/games/build-record.mjs), not a game's file.
    "build.json",
    "package-lock.json",
    "package.json",
    "vite.config.js",
    "README.md",
    ".gitignore",
]);
const TEXT = /\.(js|mjs|ts|json|html|css|md)$/;

const BRIEF_NOTE = (name) =>
    `> **Starter brief.** This describes ${name} as \`oncyber new\` created it: the\n` +
    "> starter, unchanged. Rewrite each section for your own before\n" +
    "> you change the code; the check holds the game to what is written here,\n" +
    "> and warns (`BRIEF_STARTER`) until this note is deleted.\n" +
    "> How to write one: `npx oncyber docs brief`.\n";

function walk(dir, base = dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (SKIP.has(entry.name)) return [];
        const path = join(dir, entry.name);
        return entry.isDirectory()
            ? walk(path, base)
            : [relative(base, path).split("\\").join("/")];
    });
}

/** The words starter/ leaves for the new game's id and name. */
const fill = (text, { id, name }) =>
    text.split("%ID%").join(id).split("%NAME%").join(name);

/**
 * How a new game's package.json names this package. Installed from npm, by
 * its version range, so the game installs anywhere (another machine, CI, a
 * clone): never by the folder it happens to sit in now, which may be npx's
 * cache. Run from a checkout of the repository, the game points at the
 * checkout: a short relative path when it is nearby, else the full one.
 */
export function packageSpec(
    target,
    { packed = PACKED, version = packageVersion() } = {}
) {
    if (packed) return `^${version}`;
    const near = relative(resolve(target), PACKAGE).split("\\").join("/");
    return `file:${
        near && near.split("/").filter((part) => part === "..").length <= 3
            ? near
            : PACKAGE
    }`;
}

const packageVersion = () =>
    JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")).version;

/** What `name` may be: it is written into HTML, JSON and Markdown as is. */
export function starterProblem({ id, name }) {
    if (!STARTER_ID.test(id ?? ""))
        return "the id is 3 to 32 lowercase letters, digits or dashes, starting with a letter";
    if (idProblem(id)) return idProblem(id);
    if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 60 ||
        /["\\<>&`$\n\r]/.test(name)
    )
        return "the name is plain text, at most 60 characters";
    return null;
}

/**
 * Write the starter into `target`.
 *
 * @param {{ target: string, id: string, name?: string, template?: string,
 *   overlay?: string, pkg?: string, site?: string, experience?: boolean }} options
 *   `template` is Empty Space's folder, `overlay` the files kept in
 *   starter/, `pkg` the dependency the game's package.json names for this
 *   package (its version range when installed, a `file:` path from a
 *   checkout), `site` the site its commands talk to (a name auth.mjs
 *   knows, or an origin), `experience` lays the furnished place over it.
 * @returns {{ target: string, files: string[] }}
 */
export function createStarter({
    target,
    id,
    name = id,
    template = sdk("games", TEMPLATE_ID),
    overlay = join(PACKAGE, "starter"),
    pkg = packageSpec(target),
    site = STARTER_SITE,
    experience = false,
}) {
    const problem = starterProblem({ id, name });
    if (problem) throw new Error(problem);
    target = resolve(target);
    if (existsSync(target) && readdirSync(target).length)
        throw new Error(
            `./${basename(
                target
            )} already exists and is not empty: choose another id, or run this where that folder is not`
        );
    if (!existsSync(join(template, "game.json")))
        throw new Error("the starter template is missing from this package");
    mkdirSync(target, { recursive: true });
    const rename = (text) =>
        text.split(TEMPLATE_ID).join(id).split(TEMPLATE_NAME).join(name);
    const files = [];
    const write = (path, text) => {
        mkdirSync(dirname(join(target, path)), { recursive: true });
        writeFileSync(join(target, path), text);
        files.push(path);
    };

    const layer = join(overlay, "experience");
    const layered = new Set(experience ? walk(layer) : []);
    const source = (path) => (layered.has(path) ? layer : template);
    const paths = [...new Set([...walk(template), ...layered])];

    for (const path of paths) {
        const from = source(path);
        if (!TEXT.test(path)) {
            mkdirSync(dirname(join(target, path)), { recursive: true });
            cpSync(join(from, path), join(target, path));
            files.push(path);
            continue;
        }
        let text = readFileSync(join(from, path), "utf8");
        text = from === layer ? fill(text, { id, name }) : rename(text);
        if (path === "BRIEF.md")
            text = text.replace(/^(# .*\n)/, `$1\n${BRIEF_NOTE(name)}`);
        write(path, text);
    }

    const from = JSON.parse(
        readFileSync(join(template, "package.json"), "utf8")
    );
    write(
        "package.json",
        JSON.stringify(
            {
                name: id,
                version: "0.1.0",
                private: true,
                type: "module",
                // The id the game is checked and published under, and the
                // site its commands talk to.
                oncyber: { id, site },
                scripts: {
                    dev: "vite --host 127.0.0.1",
                    build: "vite build",
                    test: "node --test test/*.test.js",
                    check: "oncyber check",
                },
                dependencies: from.dependencies,
                devDependencies: { ...from.devDependencies, oncyber: pkg },
            },
            null,
            2
        ) + "\n"
    );
    for (const file of readdirSync(overlay, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name))
        write(
            // npm leaves a file named .gitignore out of a package.
            file === "gitignore" ? ".gitignore" : file,
            fill(
                readFileSync(
                    join(
                        experience && existsSync(join(layer, file))
                            ? layer
                            : overlay,
                        file
                    ),
                    "utf8"
                ),
                { id, name }
            )
        );
    return { target, files: files.sort() };
}
