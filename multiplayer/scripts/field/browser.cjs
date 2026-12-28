// CHROMIUM=/path/to/chromium node browser.cjs /path/to/field.html
// A mobile viewport exercises layout only. Both clients run on this CPU.
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { createLabServer } = require("./server.cjs");

async function test() {
    const file = process.argv[2];
    const relay = process.env.LAB_TURN && JSON.parse(process.env.LAB_TURN);
    const reports = [];
    const errors = [];
    const server = createLabServer(readFileSync(file), (value) => reports.push(JSON.parse(value)));
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    try {
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const url = "http://127.0.0.1:" + server.address().port;
        const a = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
        const b = await browser.newPage();
        const pages = [a, b];
        async function configure(p) {
            if (relay) {
                await p.click("summary");
                await p.fill("#ice", relay.urls);
                await p.fill("#user", relay.username);
                await p.fill("#key", relay.credential);
                await p.check("#relay");
            }
        }

        for (const p of pages) {
            p.on("pageerror", () => errors.push("client error"));
            p.setDefaultTimeout(30000);
            await p.goto(url);
        }
        assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await a.click("#run");
        await a.waitForFunction(() => !document.querySelector("#save").disabled);
        await a.click("#share");
        await a.waitForFunction(() => document.querySelector("#delivery").textContent.includes("received"));
        const [trial] = reports;
        assert.equal(trial.kind, "rollback");
        assert.equal(trial.two.errors + trial.six.errors, 0);
        assert.equal(trial.two.checks + trial.six.checks, 512);
        console.log(JSON.stringify(trial));
        if (process.env.LAB_SCREEN) await a.screenshot({ path: process.env.LAB_SCREEN, fullPage: true });
        if (process.env.LAB_CPU_ONLY) return;
        await a.click("#create");
        assert.match(await a.textContent("#status"), /trust/);
        for (const p of pages) {
            await configure(p);
            await p.check("#consent");
        }
        await a.click("#create");
        await a.waitForFunction(() => document.querySelector("#pairCode").textContent.length === 10 || document.querySelector("#status").textContent.includes("Could not connect"));
        assert.equal((await a.textContent("#pairCode")).length, 10, "No pairing code. Check ICE candidates.");
        await b.fill("#code", await a.textContent("#pairCode"));
        await b.click("#join");
        await Promise.all(pages.map((p) => p.waitForFunction(() => !document.querySelector("#network").disabled)));
        await b.click("#network");
        for (const p of pages) {
            await p.waitForFunction(() => document.querySelector("#status").textContent.includes("Round trip"));
            const result = JSON.parse(await p.textContent("#results")).network;
            assert.equal(result.status, "complete");
            assert.ok(result.events.echoed > 0 && result.input.echoed > 0 && result.snapshot.echoed > 0);
            if (relay) assert.equal(result.local, "relay");
            await p.click("#share");
            await p.waitForFunction(() => document.querySelector("#delivery").textContent.includes("received"));
            console.log(JSON.stringify(result));
        }
        assert.equal(reports.length, 3);
        // Disconnecting one peer also disables the other peer's stop
        // button. Do not race that notification by clicking both.
        await a.click("#stop");
        assert.ok(await a.locator("#stop").isDisabled());
        for (const p of pages) {
            await p.goto(url + "#manual");
            await p.reload();
            assert.ok(await p.locator("#share").isHidden());
            await configure(p);
            await p.check("#consent");
        }
        // Manual mode can be used without a signaling server.
        await a.click("#offer");
        for (const [from, to] of [
            [a, b],
            [b, a],
        ]) {
            await from.waitForFunction(() => document.querySelector("#outbound").value.length > 0);
            const signal = await from.inputValue("#outbound");
            await to.fill("#inbound", signal);
            await to.click("#accept");
        }
        await a.waitForFunction(() => !document.querySelector("#network").disabled);
        await a.click("#stop");
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
}
test().catch((error) => {
    // Playwright call logs may contain pairing information.
    console.error(
        error.name,
        error.stack?.split("\n").find((s) => s.includes("browser.cjs"))
    );
    process.exitCode = 1;
});
