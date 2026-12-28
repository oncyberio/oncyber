// Loaded exclusively by direct-lab.cjs. esbuild maps "fixture" to an
// explicitly supplied local HOTFOOT source tree, or its pinned SDK.
import { createMatch } from "fixture/src/match.js";
import { idle } from "fixture/src/rules/state.js";
import { dealCrews } from "fixture/src/rules/roster.js";
import { matchAuthority } from "lab-sdk/roster.ts";
import { createPartyLink } from "lab-sdk/partyLink.ts";

const link = createPartyLink();
const flags = new URLSearchParams(location.search);
const prediction = flags.has("predict");
const ticks = new Map<number, string[]>();
let corrections = 0,
    replays = 0,
    lastSnapshot = -1,
    snapshotAgeAtPress = -1,
    error = 0;
const game = createMatch({
    link,
    authorityOf: matchAuthority,
    self: () => link.roster.self,
    now: () => performance.now(),
    prediction,
    phaseClock: flags.has("phase"),
    wan: flags.has("wan"),
    rolling: flags.has("rolling"),
    newId: () => "local",
    trace(e) {
        if (e.kind === "snapshot") lastSnapshot = step;
        if (e.kind === "step" && step >= 350) {
            // Preserve the last version of each tick after any replay.
            ticks.set(
                e.tick,
                Object.keys(e.inputs).filter((id) => e.inputs[id]?.z)
            );
        }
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
const clocks: [number, number, number][] = [];
let step = 0,
    origin = 0,
    onset = -1,
    shirt = -1;
addEventListener("message", (e) => {
    if (e.source !== parent || e.origin !== location.origin || e.data.type !== "lab-step") return;
    const host = link.roster.host === link.roster.self;
    if (step === (host ? 0 : 18)) game.startParty("versus", options);
    if (step === 350) {
        if (lastSnapshot >= 0) snapshotAgeAtPress = step - lastSnapshot;
        shirt = game.me.p;
        origin = game.view.players[shirt].z;
    }
    const room = link.time();
    // One computer runs the room and every frame, so the truth is known.
    if (room) clocks.push([step, room.time - performance.timeOrigin - performance.now(), room.error]);
    const begin = performance.now();
    game.update(1 / 60, () => ({
        ...idle(),
        z: step < 350 ? 0 : origin > 0 ? -1 : 1,
    }));
    times.push(performance.now() - begin);
    if (step >= 350 && onset < 0 && Math.abs(game.view.players[shirt].z - origin) > 0.001) onset = step - 350;
    if (++step === 390) {
        times.sort((a, b) => a - b);
        const credited = new Map<string, number>();
        for (const [tick, ids] of ticks) {
            for (const id of ids) credited.set(id, Math.min(tick, credited.get(id) ?? Infinity));
        }
        const own = credited.get(link.roster.self);
        parent.postMessage(
            {
                type: "lab-done",
                host,
                onset,
                seats: game.view.humans.length,
                error,
                corrections,
                snapshotAgeAtPress,
                replays,
                clocks,
                appliedGaps: own === undefined ? [] : Array.from(credited, ([id, t]) => (id === link.roster.self ? null : t - own)).filter((gap) => gap !== null),
                dropped: link.channel.stats.dropped,
                ms: [0.5, 0.95, 0.99].map((q) => times[Math.ceil(times.length * q) - 1]),
            },
            location.origin
        );
    }
});
