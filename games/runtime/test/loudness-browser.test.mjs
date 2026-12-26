// Very different games come out equally loud, in Chromium's own Web Audio
// (loudness-measure.mjs).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { browserForTests } from "../../../scripts/games/test/browser.mjs";
import { TARGET_LUFS } from "../src/loudness.ts";

const { chromium, skip } = browserForTests();
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const PAGE = `<!doctype html><script type="module">
import { createGameAudio } from "/audio.ts";
import * as loudness from "/loudness.ts";
import { measure } from "/loudness-measure.mjs";
measure({ createGameAudio, loudness }).then((it) => (window.result = it), (e) => (window.result = { failed: String(e) }));
</script>`;

test("every game leaves the output as loud as the next", { skip }, async () => {
    const server = createServer(async (request, response) => {
        const name = request.url.slice(1);
        let body = null;
        if (!name) body = PAGE;
        else if (name === "loudness-measure.mjs") body = await read(name);
        else if (/^[a-z]+\.ts$/.test(name))
            body = stripTypeScriptTypes(await read(`../src/${name}`));
        response.writeHead(body ? 200 : 404, {
            "content-type": name ? "text/javascript" : "text/html",
        });
        response.end(body);
    });
    await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
    const browser = await chromium.launch();
    let heard;
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        await page.waitForFunction(() => window.result, null, {
            timeout: 60000,
        });
        heard = await page.evaluate(() => window.result);
    } finally {
        await browser.close();
        server.close();
    }
    const said = JSON.stringify(heard);
    assert.ok(!heard.failed, said);
    const { games } = heard;
    // They start far apart, and end within the 2 LU the standard allows.
    assert.ok(games.loud.made - games.quiet.made > 20, said);
    for (const { out, peak } of Object.values(games)) {
        assert.ok(Math.abs(out - TARGET_LUFS) <= 2, said);
        assert.ok(peak <= -1, said);
    }
    assert.ok(Math.abs(heard.remembered - TARGET_LUFS) <= 2, said);
    // The meter hears the music though its slider is down.
    assert.ok(heard.slidMade > heard.aloneMade + 1, said);
    assert.ok(heard.slid < heard.alone, said);
});
