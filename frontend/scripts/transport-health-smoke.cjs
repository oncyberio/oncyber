// Uses isolated local Chromium and synthetic data. No analytics upload.
// NODE_PATH may point to a tool folder containing esbuild and playwright.
const { build } = require("esbuild");
const { chromium } = require("playwright");
const http = require("node:http");
const path = require("node:path");
const assert = require("node:assert/strict");
async function main() {
    const bundle = await build({
        stdin: {
            contents:
                'import {createTransportMonitor} from "./features/games/health/transportHealth"; window.createMonitor = createTransportMonitor;',
            resolveDir: path.join(__dirname, ".."),
        },
        bundle: true,
        write: false,
        platform: "browser",
    });
    const server = http.createServer((_req, res) =>
        res.end("<!doctype html><title>Local transport telemetry smoke</title>")
    );
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    let browser;
    try {
        browser = await chromium.launch({
            headless: true,
            ...(process.env.CHROMIUM
                ? { executablePath: process.env.CHROMIUM }
                : {}),
            args: [
                "--disable-features=WebRtcHideLocalIpsWithMdns",
                "--use-fake-device-for-media-stream",
                "--use-fake-ui-for-media-stream",
            ],
        });
        const page = await browser.newPage();
        await page.goto("http://127.0.0.1:" + server.address().port);
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const result = await page.evaluate(async () => {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
            });
            stream.getTracks().forEach((t) => t.stop());
            const first = new RTCPeerConnection({ iceServers: [] });
            const second = new RTCPeerConnection({ iceServers: [] });
            const wait = (ms) =>
                new Promise((resolve) => setTimeout(resolve, ms));
            const until = async (condition) => {
                const deadline = Date.now() + 10000;
                while (!condition()) {
                    if (Date.now() > deadline)
                        throw new Error("Timed out opening local ICE");
                    await wait(25);
                }
            };
            let time = 0;
            const events = [];
            const monitor = window.createMonitor({
                send: (event) => events.push(event),
                roomType: "party",
                directPolicy: "direct",
                now: () => time,
            });
            monitor.attach(first, "match");
            const sender = first.createDataChannel("state", {
                ordered: false,
                maxRetransmits: 0,
            });
            let received = 0;
            second.ondatachannel = ({ channel }) => {
                channel.onmessage = ({ data }) => {
                    received += data.length;
                };
            };
            try {
                await first.setLocalDescription(await first.createOffer());
                await until(() => first.iceGatheringState === "complete");
                await second.setRemoteDescription(first.localDescription);
                await second.setLocalDescription(await second.createAnswer());
                await until(() => second.iceGatheringState === "complete");
                await first.setRemoteDescription(second.localDescription);
                await until(() => sender.readyState === "open");
                const message = "synthetic".repeat(60);
                sender.send(message);
                await until(() => received >= message.length);
                monitor.dataChannelSent(message.length);
                monitor.connection("connected");
                time = 10000;
                monitor.tick(2);
                await wait(300);
                time = 12000;
                monitor.flush();
                return { received, event: events[0] };
            } finally {
                monitor.dispose();
                first.close();
                second.close();
            }
        });
        assert(result.event.matchDirectSentBytes > 0, JSON.stringify(result));
        assert.equal(result.event.matchTurnSentBytes, 0);
        assert.equal(result.event.dataChannelSentBytes, result.received);
        assert(!JSON.stringify(result.event).includes("synthetic"));
        console.log(
            JSON.stringify({
                received: result.received,
                directSentBytes: result.event.matchDirectSentBytes,
                statsSamples: result.event.peerStatsSamples,
                turnSentBytes: result.event.matchTurnSentBytes,
            })
        );
    } finally {
        if (browser) await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
