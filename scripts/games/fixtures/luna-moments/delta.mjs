// Generate a reviewable SDK source patch plus a reproducible transport delta
// for the commerce preview. Run only after checking both Vite builds.
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readFile,
    readdir,
    rm,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const [, , original, modified] = process.argv;
const published = JSON.parse(
    await readFile(join(original, ".oncyber/published.json"))
);
const root = fileURLToPath(new URL("../../../../frontend/", import.meta.url));
const output = join(root, "scripts/luna-postcard");
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const scratch = await mkdtemp(join(tmpdir(), "park-delta-"));
const files = [];
const write = (file, data) =>
    writeFile(file, JSON.stringify(data, null, 4) + "\n");
try {
    const names = ["index.html", "index.js", "index.css", "capture.js"];
    const changed = new Set();
    for (const [side, dir] of [
        ["a", original],
        ["b", modified],
    ]) {
        await mkdir(join(scratch, side));
        const assets = await readdir(join(dir, "dist/assets"));
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            const [entry, ext] = name.split(".");
            const matches = assets.filter(
                (f) => f.startsWith(entry + "-") && f.endsWith("." + ext)
            );
            if (i) assert.equal(matches.length, 1);
            const path = i ? "assets/" + matches[0] : name;
            const data = await readFile(join(dir, "dist", path));
            await writeFile(
                join(scratch, side, name),
                Buffer.concat([Buffer.from([0]), data])
            );
            if (side === "a") {
                files.push({ name, from: path, before: digest(data) });
                changed.add(path);
            } else Object.assign(files[i], { to: path, after: digest(data) });
        }
    }
    for (const file of published.files) {
        if (
            changed.has(file) ||
            ["network.json", "credits.json"].includes(file)
        )
            continue;
        assert.equal(
            digest(await readFile(join(original, "dist", file))),
            digest(await readFile(join(modified, "dist", file))),
            file
        );
    }
    let patch;
    try {
        execFileSync(
            "git",
            [
                "diff",
                "--no-index",
                "--binary",
                "--no-prefix",
                "--no-renames",
                "--",
                "a",
                "b",
            ],
            { cwd: scratch, maxBuffer: 5000000 }
        );
    } catch (err) {
        if (err.status !== 1) throw err;
        patch = gzipSync(err.stdout);
    }
    assert.ok(patch?.length);
    await writeFile(join(output, "changes.patch.gz"), patch);
    const network = digest(await readFile(join(original, "dist/network.json")));
    await write(join(output, "files.json"), {
        patch: digest(patch),
        network,
        files,
    });
    await write(join(root, "features/games/commerce/moments/preview.json"), {
        base: published.release,
        folder: "luna-postcard-" + digest(patch).slice(0, 16),
    });
} finally {
    await rm(scratch, { recursive: true, force: true });
}
