#!/usr/bin/env node
/**
 * Licensed fonts (Aeonik, PP Editorial New, PP Neue Bit) are not in the
 * repository. When LICENSED_FONTS_URL points at a .tar.gz of the font files,
 * this downloads it into public/fonts/licensed before dev/build. The Oncyber
 * dev and console-home previews can load the same private Blob archive.
 * See docs/fonts.md.
 *
 * LICENSED_FONTS_URL    https URL of a .tar.gz with the font files at its root
 * LICENSED_FONTS_TOKEN  optional explicit bearer token for other deployments
 * Vercel supplies BLOB_STORE_ID and VERCEL_OIDC_TOKEN for a linked store.
 */
import { mkdir, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(here, "../public/fonts/licensed");

const present = async () =>
    (await readdir(target).catch(() => [])).some((name) =>
        /\.(otf|ttf|woff2?)$/i.test(name)
    );

function storeHost(env) {
    const id = env.BLOB_STORE_ID?.trim().replace(/^store_/i, "");
    return id && /^[a-z0-9]+$/i.test(id)
        ? `${id.toLowerCase()}.private.blob.vercel-storage.com`
        : undefined;
}

// Discover the archive only on Oncyber's approved previews. Pin the input
// so another writer on the store cannot change a build.
const devArchiveHash =
    "6f70f6f97b2d26e4a92fc9003726ce44110c1caa256c4b778f9e648d0245e214";

export function devArchive(env) {
    const host = storeHost(env);
    if (
        host &&
        env.VERCEL_OIDC_TOKEN &&
        !env.LICENSED_FONTS_TOKEN &&
        env.VERCEL_ENV === "preview" &&
        env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
        env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
        (env.VERCEL_GIT_COMMIT_REF === "dev" ||
            env.VERCEL_GIT_COMMIT_REF === "console-home")
    )
        return `https://${host}/oncyber-fonts.tar.gz`;
}

export async function downloadFonts(url, env, request = fetch) {
    if (!URL.canParse(url)) throw Error("Invalid LICENSED_FONTS_URL.");
    const source = new URL(url);
    // The build token also authenticates other services. Never send it to a
    // custom archive host, another store, a non-default port or a redirect.
    const linked =
        source.protocol === "https:" &&
        !source.username &&
        !source.password &&
        source.host === storeHost(env);
    const token = env.LICENSED_FONTS_TOKEN || (linked && env.VERCEL_OIDC_TOKEN);
    const response = await request(source, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
        redirect: linked && token ? "error" : "follow",
    }).catch(() => {
        throw Error(
            "Licensed fonts: download failed. Check LICENSED_FONTS_URL."
        );
    });
    if (!response.ok) {
        const hint =
            source.hostname.endsWith(".private.blob.vercel-storage.com") &&
            [401, 403].includes(response.status)
                ? " Check the Blob connection and OIDC for this environment."
                : "";
        throw Error(
            `Licensed fonts: download failed (${response.status}).${hint}`
        );
    }
    return Buffer.from(await response.arrayBuffer());
}

export async function loadArchive(env, request = fetch) {
    if (env.LICENSED_FONTS_URL)
        return downloadFonts(env.LICENSED_FONTS_URL, env, request);
    const url = devArchive(env);
    if (!url) return;
    try {
        const bytes = await downloadFonts(url, env, request);
        if (createHash("sha256").update(bytes).digest("hex") === devArchiveHash)
            return bytes;
        console.warn("Licensed fonts: unexpected dev archive checksum.");
    } catch (error) {
        console.warn(error.message);
    }
}

async function main() {
    const input = await loadArchive(process.env);
    if (!input) {
        console.log(
            (await present())
                ? "Licensed fonts: using files already in public/fonts/licensed."
                : "Licensed fonts: no archive available, using open fallback fonts."
        );
        return;
    }
    await mkdir(target, { recursive: true });
    execFileSync("tar", ["-xzf", "-", "-C", target, "--no-same-owner"], {
        input,
    });
    console.log(
        `Licensed fonts: ${(await readdir(target)).length} files ready.`
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    await main();
}
