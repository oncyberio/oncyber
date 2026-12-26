// Manual smoke test after either the park or the preview has shipped.
// Only fetch public game files. Never open checkout or connect a wallet.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const preview = require("../../../../frontend/features/games/commerce/moments/preview.json");
const delta = require("../../../../frontend/scripts/luna-postcard/files.json");

const origin = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
const park = "luna-luna-1987";
async function read(path) {
    const response = await fetch(origin + path, {
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
    });
    assert.ok(response.ok, path + " returned " + response.status);
    return Buffer.from(await response.arrayBuffer());
}

const html = await read("/games/" + park);
const data = html
    .toString()
    .match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
assert.ok(data, "Missing game page data");
const { frame } = JSON.parse(data[1]).props.pageProps;
assert.equal(frame?.source, "hosted");
assert.equal(
    frame.release,
    preview.base,
    "Park changed. Rebuild the preview using the new release."
);
assert.equal(
    frame.src,
    `/api/games/releases/${park}/${preview.base}/index.html`
);

const path = "/game-builds/" + preview.folder + "/";
for (const { name, to, after } of delta.files) {
    let bytes = await read(path + to);
    if (name === "index.html") {
        // The host inserts a receipt helper after checking the game entry.
        const helper =
            /<script defer src="\.\/assets\/receipt-[a-f0-9]+\.js"><\/script>/;
        assert.match(bytes.toString(), helper);
        bytes = Buffer.from(bytes.toString().replace(helper, ""));
    }
    assert.equal(createHash("sha256").update(bytes).digest("hex"), after, to);
}
console.log(
    "Matched hosted park and dev-commerce files",
    preview.base,
    preview.folder
);
