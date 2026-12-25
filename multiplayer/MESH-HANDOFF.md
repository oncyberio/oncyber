# Social mesh experiment

This is a private, opt-in test on the v2 shared lobby. Keep the service
flag and frontend flag unset for normal operation. The paired games branch
is lab/fair-mesh. See hotfoot/NETPLAY.md for the provisional goal experiment
and its unresolved guest clock sensitivity.

Set LOBBY_MESH=1 on the world service. Build the frontend with
NEXT_PUBLIC_LOBBY_MESH=relay for TURN-only tests or direct for ordinary ICE.
Direct discovery can reveal addresses to nearby participants. Only after
consent, set localStorage key oncyber:lobby-mesh on each test origin to
the same policy string, then reload. Remove the key and reload to disable.
A public rollout needs a consent and revocation interface.

The gateway chooses mutual neighbors within the visible roster and retains
people moving together. It prioritizes explicit pins. Desktop peers have up
to seven links, touch and low-core devices three, and data saver disables
participation. Preview motion uses a separate clock and buffer. The server
continues to validate inputs. Both peers must report health before routine
nearby snapshots drop from 20 to 5 Hz. Urgent updates stay enabled.
No cross-peer forwarding, identity changes or voice privileges are granted.

Run from multiplayer with dependencies installed.

```sh
npm run test:lobby-world
node -r ts-node/register/transpile-only scripts/mesh-crowd.ts
node -r ts-node/register/transpile-only scripts/mesh-browser.cjs
```

The crowd script models healthy links with real gateway code. Its 10,000
actor pass only exercises topology. The browser check needs Chromium,
Playwright and esbuild on the module path. Use LAB_PEERS=2, 4 or 8.
LAB_TURN optionally supplies an RTCIceServer JSON object through the
environment. Keep it private. The harness uses a loopback WebSocket and
the real transport, peer channels and motion sampler, without 3D rendering.

Local Chromium 156 connected 2, 4 and 8 peers through a temporary TURN
fixture. Suspending the first participant removed its links and left
the other participants connected. Host-only ICE failed in this environment.
Relay bytes still cost money. Test direct ICE across networks, device frame
pacing, impairment and peer churn before rollout. Rerun the crowd script
after the final retention tuning. The full frontend type comparison showed
78 additional diagnostics in .next/types/validator.ts.
