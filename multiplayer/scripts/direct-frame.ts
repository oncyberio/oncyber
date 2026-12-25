// Loaded exclusively by direct-lab.cjs. esbuild maps "fixture" to an
// explicitly supplied local HOTFOOT source tree, or its pinned SDK.
import { createMatch } from "fixture/src/match.js";
import { idle } from "fixture/src/rules/state.js";
import { dealCrews } from "fixture/src/rules/roster.js";
import { matchAuthority } from "lab-sdk/roster.ts";
import { createPartyLink } from "lab-sdk/partyLink.ts";

const link = createPartyLink();
const prediction = location.search === "?predict";
let corrections = 0,
    replays = 0,
    error = 0;
const game = createMatch({
    link,
    authorityOf: matchAuthority,
    self: () => link.roster.self,
    now: () => performance.now(),
    prediction,
    newId: () => "local",
    trace(e) {
        if (e.kind === "rewind") replays++;
        if (e.kind === "correction") {
            corrections++;
            error = Math.max(error, e.distance);
        }
    },
});
const options = {
    seed: 5,
    arena: "rooftop",
    duration: 60,
    crews: dealCrews(() => 0.41, ["summer"], ["ember"]),
    level: [0.5, 0.5],
};
const times: number[] = [];
let step = 0,
    origin = 0,
    onset = -1,
    shirt = -1;
addEventListener("message", (e) => {
    if (e.source !== parent || e.origin !== location.origin || e.data.type !== "lab-step") return;
    const host = link.roster.host === link.roster.self;
    if (step === (host ? 0 : 18)) game.startParty("versus", options);
    if (step === 350) {
        shirt = game.me.p;
        origin = game.view.players[shirt].z;
    }
    const begin = performance.now();
    game.update(1 / 60, () => ({
        ...idle(),
        z: step < 350 ? 0 : origin > 0 ? -1 : 1,
    }));
    times.push(performance.now() - begin);
    if (step >= 350 && onset < 0 && Math.abs(game.view.players[shirt].z - origin) > 0.001) onset = step - 350;
    if (++step === 390) {
        times.sort((a, b) => a - b);
        parent.postMessage(
            {
                type: "lab-done",
                host,
                onset,
                seats: game.view.humans.length,
                error,
                corrections,
                replays,
                dropped: link.channel.stats.dropped,
                ms: [0.5, 0.95, 0.99].map((q) => times[Math.ceil(times.length * q) - 1]),
            },
            location.origin
        );
    }
});
