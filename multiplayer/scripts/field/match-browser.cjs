// Run using the same local server and optional private TURN as browser.cjs.
const { chromium } = require("playwright");
const { once } = require("node:events");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { createLabServer } = require("./server.cjs");

async function main() {
    const relay = process.env.LAB_TURN && JSON.parse(process.env.LAB_TURN);
    const server = createLabServer(readFileSync(process.argv[2]), () => assert.fail("Unexpected upload"));
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    try {
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const pages = [await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }), await browser.newPage()];
        const [a, b] = pages;
        const errors = [];
        for (const p of pages) {
            p.on("pageerror", () => errors.push("page error"));
            await p.goto("http://127.0.0.1:" + server.address().port + "/#manual");
            assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            if (relay) {
                await p.click("summary");
                await p.fill("#ice", relay.urls);
                await p.fill("#user", relay.username);
                await p.fill("#key", relay.credential);
                await p.check("#relay");
            }
            await p.check("#consent");
        }
        await a.click("#offer");
        for (const [from, to] of [
            [a, b],
            [b, a],
        ]) {
            await from.waitForFunction(() => document.querySelector("#outbound").value.length > 0);
            await to.fill("#inbound", await from.inputValue("#outbound"));
            await to.click("#accept");
        }
        await a.waitForFunction(() => !document.querySelector("#network").disabled);
        for (const mode of ["improved", "baseline", "rolling"]) {
            await a.selectOption("#mode", mode);
            await a.click("#network");
            const [host, guest] = await Promise.all(
                pages.map(async (p) => {
                    await p.waitForFunction((mode) => document.querySelector("#results").textContent.includes(mode) || document.querySelector("#status").textContent.includes("Incomplete"), mode);
                    assert.match(await p.textContent("#status"), /complete ·/);
                    return JSON.parse(await p.textContent("#results"));
                })
            );
            console.log(JSON.stringify({ host, guest }));
            for (const [p, q] of [
                [host, guest],
                [guest, host],
            ]) {
                assert.equal(p.mode, mode);
                assert.equal(p.taps, 24);
                assert.equal(p.transport.sdk.dropped, 0);
                assert.equal(p.transport.invalid, 0);
                assert.equal(p.transport.sent, q.transport.received);
                assert.equal(p.transport.bytes, q.transport.receivedBytes);
                if (relay) assert.equal(p.route.local, "relay");
            }
            assert.ok(host.replayMatches);
            assert.equal(host.guestSchedule.length, 24);
            assert.equal(host.guestEdges.length, 24);
            assert.ok(host.guestSchedule.every((tap) => Number.isInteger(tap.arrival)));
            assert.deepEqual(require("./match-review.cjs").review(host, guest).failures, []);
            assert.equal(host.missed + host.duplicates, 0);
            assert.deepEqual(host.score, guest.score);
            assert.equal(guest.transport.compact > 0, mode !== "baseline");
            assert.equal(guest.ackMs.n, 24);
            assert.equal(guest.dispatchMs.n, 24);
        }
        await a.click("#stop");
        await b.waitForFunction(() => document.querySelector("#status").textContent.includes("disconnected"));
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
