import assert from "node:assert/strict";
import test from "node:test";
import {
    devArchive,
    downloadFonts,
    loadArchive,
} from "./fetch-licensed-fonts.mjs";

const url = "https://a1bc.private.blob.vercel-storage.com/oncyber-fonts.tar.gz";
const env = { BLOB_STORE_ID: "store_A1bC", VERCEL_OIDC_TOKEN: "short-lived" };
const dev = {
    ...env,
    VERCEL_ENV: "preview",
    VERCEL_GIT_REPO_OWNER: "oncyberio",
    VERCEL_GIT_REPO_SLUG: "oncyber",
    VERCEL_GIT_COMMIT_REF: "dev",
};

const consoleHome = { ...dev, VERCEL_GIT_COMMIT_REF: "console-home" };

test("only the linked Oncyber dev and console-home previews discover the archive", () => {
    for (const preview of [dev, consoleHome]) {
        assert.equal(devArchive(preview), url);
        for (const override of [
            { VERCEL_ENV: "production" },
            { VERCEL_GIT_COMMIT_REF: "dev-commerce" },
            { VERCEL_GIT_COMMIT_REF: "console-home-copy" },
            { VERCEL_GIT_REPO_OWNER: "fork" },
            { VERCEL_GIT_REPO_SLUG: "other" },
            { VERCEL_OIDC_TOKEN: "" },
            { BLOB_STORE_ID: "" },
            { BLOB_STORE_ID: "evil.example/path" },
            { LICENSED_FONTS_TOKEN: "unrelated" },
        ]) {
            assert.equal(devArchive({ ...preview, ...override }), undefined);
        }
    }
});

for (const preview of [dev, consoleHome]) {
    test(`${preview.VERCEL_GIT_COMMIT_REF} falls back when its archive is missing or changed`, async () => {
        for (const status of [404, 403, 200]) {
            let received;
            const bytes = await loadArchive(
                preview,
                async (source, options) => {
                    received = [
                        source.href,
                        options.headers.authorization,
                        options.redirect,
                    ];
                    return new Response("unverified archive", { status });
                }
            );
            assert.deepEqual(received, [url, "Bearer short-lived", "error"]);
            assert.equal(bytes, undefined);
        }
    });
}

test("an explicit URL overrides discovery and still fails on errors", async () => {
    const source = "https://fonts.example.org/configured.tar.gz";
    await assert.rejects(
        loadArchive(
            { ...dev, LICENSED_FONTS_URL: source },
            async (target, options) => {
                assert.equal(target.href, source);
                assert.deepEqual(options.headers, {});
                return new Response("", { status: 404 });
            }
        ),
        /download failed \(404\)/
    );
});

async function optionsFor(source, settings = env) {
    let options;
    const data = await downloadFonts(source, settings, async (target, init) => {
        assert.equal(target.href, source);
        options = init;
        return new Response("archive");
    });
    assert.equal(data.toString(), "archive");
    return options;
}

test("both Vercel store ID formats authenticate only a direct private download", async () => {
    for (const id of ["store_A1bC", "A1bC"]) {
        const options = await optionsFor(url, { ...env, BLOB_STORE_ID: id });
        assert.equal(options.headers.authorization, "Bearer short-lived");
        assert.equal(options.redirect, "error");
    }
});

test("no build credential is attached to any other destination", async () => {
    for (const source of [
        url.replace("https:", "http:"),
        url.replace("a1bc", "other"),
        url.replace(".private.", ".public."),
        url.replace(".com/", ".com:8443/"),
        url.replace(".com/", ".com.example.org/"),
        url.replace(".com/", ".com@example.org/"),
        "https://fonts.example.org/oncyber-fonts.tar.gz",
    ]) {
        assert.deepEqual((await optionsFor(source)).headers, {});
    }
    for (const missing of ["BLOB_STORE_ID", "VERCEL_OIDC_TOKEN"]) {
        const settings = { ...env, [missing]: undefined };
        assert.deepEqual((await optionsFor(url, settings)).headers, {});
    }
});

test("an explicit bearer token continues to work for existing deployments", async () => {
    for (const source of [url, "https://fonts.example.org/fonts.tar.gz"]) {
        const options = await optionsFor(source, {
            ...env,
            LICENSED_FONTS_TOKEN: "explicit",
        });
        assert.equal(options.headers.authorization, "Bearer explicit");
    }
});

test("a denied download fails the build without logging tokens or the signed URL", async () => {
    const signed = url + "?private=secret";
    await assert.rejects(
        downloadFonts(
            signed,
            env,
            async () => new Response("secret", { status: 403 })
        ),
        /^Error: Licensed fonts: download failed \(403\)\. Check the Blob connection and OIDC for this environment\.$/
    );
    await assert.rejects(
        downloadFonts(signed, env, async () => {
            throw Error(signed);
        }),
        /^Error: Licensed fonts: download failed\. Check LICENSED_FONTS_URL\.$/
    );
});
