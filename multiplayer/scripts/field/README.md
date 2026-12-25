# HOTFOOT field kit

Use this private page on hardware you control. Keep the built HTML private because it contains HOTFOOT rules. No account, external script, public signaling or hardcoded STUN or TURN provider is needed for an offline CPU check.

## On a phone

1. Open the HTML as a web page in a current browser that permits blob workers, or serve it from the private HTTPS origin below. A phone's file preview may disable JavaScript.
2. Keep the tab in front and the screen awake. Press **Run rollback**. Run it at least three times per browser. Note the phone, OS, browser, thermal state, battery mode and whether the page was served or opened locally. The page does not fingerprint the device.
3. Save each JSON separately. The p95 target is strictly below 2 ms, with no state or event mismatch. Review the worst runs and p99 as well as the median p95. A coarse clock or a background interruption invalidates a pass. Repeat on a warm device to check sustained performance.

The worker tests the actual referee with all eight bodies, including two keepers, under 1v1 and 3v3 control. It warms up for 128 corrections then times 256 eight-tick corrections per strategy per size. It compares the production four-step checkpoint strategy and full-history structured cloning against a synchronous reference. It measures JS correction CPU time without drawing, DOM input, graphics, audio, packet transit or display scanout. The regular game still runs its simulation in the sandboxed frame. Worker results alone cannot establish in-game frame time.

## Between two devices

Use two trusted endpoints. Try Wi-Fi to cellular and reverse the initiating side, then try different regions. Put the same private build on both. On both devices configure an approved ICE service for cross-network tests. A blank field gathers local candidates only. Use short-lived TURN credentials and require relay on **both** ends for relay privacy. STUN or direct paths can expose addresses to the other side. A TURN provider sees the client addresses and carries billable traffic.

-   On a private server create a code and enter it on the second device within five minutes. Keep the code private.
-   For manual pairing open the standalone file or add `#manual` and reload. Send the offer privately to the second device, paste it there and use the message, then send the answer back privately. Paste and use it on the first device. The messages include temporary ICE secrets and can include network addresses. Never attach them to a benchmark report.
-   Once connected, keep both tabs visible and press **Run peer test** on one. Save both reports and disconnect. The application sends no measurements to the workspace until **Send to workspace** is pressed. That optional action submits the latest summary on the same origin. Authenticated proxies and signaling servers still see normal request metadata. Do not log signaling bodies.

The test uses actual v1 match codec fixtures. Each side schedules 14 input and 14 snapshot packets per second on an unordered zero-retry DataChannel and two events per second on a reliable channel. This symmetric diagnostic load differs from a whole game's fanout. The run lasts 15 seconds plus one second for late deliveries. Reports separate queued or missed slots, transmitted packets, peer-reported deliveries and echoes. RTT includes an application echo. It cannot identify individual one-way delays or simulate a competitive result. A selected relay pair always incurs relay traffic, even if the displayed ICE protocol is UDP. Unknown route metadata cannot prove a direct connection.

## Local commands

Use Node 24. From the Oncyber checkout with dependencies installed, point `LAB_HOTFOOT` to the HOTFOOT **package** containing `tools/rollback-bench.js`. Put Playwright and esbuild on the module path. Use a local Chromium executable for browser tests.

```sh
export LAB_HOTFOOT=/absolute/path/to/games/hotfoot
export NODE_PATH="$LAB_HOTFOOT/node_modules"
export CHROMIUM=/path/to/chromium
cd multiplayer
node scripts/field/build.cjs "$HOME/field.html"
node scripts/field/server.cjs "$HOME/field.html"
```

The server binds to 127.0.0.1 port 3000 by default. It provides no login. Keep it local or use an owner-only authenticated HTTPS proxy. Preserve Host and overwrite forwarded host and scheme headers at the proxy. Only bind to a reachable interface with private ingress. The signaling process holds up to 32 rooms for five minutes each in memory. It writes only allowlisted, user-submitted summary fields to stdout. These summaries are self-reported and unsuitable for rewards.

Run these checks from the same multiplayer directory in a separate shell with the same variables. Provide `LAB_TURN` as a temporary JSON RTCIceServer object using a secure runtime secret when local Chromium cannot gather host candidates. Set `LAB_CPU_ONLY=1` for the browser CPU and layout check alone. Set `LAB_SCREEN` to save a layout screenshot before ICE settings are populated.

```sh
node scripts/field/server.test.cjs
node -r ts-node/register scripts/field/probe.test.ts
node scripts/field/browser.cjs "$HOME/field.html"
LAB_PHASE=1 LAB_PINNED=1 node scripts/direct-lab.cjs
LAB_PHASE=1 LAB_PINNED=1 LAB_STALL=1 node scripts/direct-lab.cjs
```

The last two commands load real game rules in sandboxed browser clients using the parent transport and local Colyseus. The stall profile suppresses only snapshots over an 18-step interval around movement onset. Direct trials assert zero room gameplay messages, even when TURN carries the transport. If the mesh changes to the room, the assertion fails intentionally. Preserve the failing trace.

For a separate native host UDP test on Linux, install `@roamhq/wrtc@0.10.0` in an isolated lab prefix and add its node_modules to NODE_PATH. No signals leave the process.

```sh
NODE_PATH="$PREFIX/node_modules:$NODE_PATH" LAB_RUNS=3 node scripts/field/native.cjs > native.json
```
