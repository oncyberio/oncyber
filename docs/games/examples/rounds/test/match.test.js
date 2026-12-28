// Whole rounds between members of a party, through a room made of plain
// objects: who runs the round, joining it, dropping out of it, carrying it
// on, and two starting at once. A template for testing your own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createMatch } from "../src/match.js";
import * as rules from "../src/round.js";

/** The channel's limit for one packet (docs/games/party.md). */
const PACKET = 1200;

/** The runtime's `matchAuthority`: the host, or the first one still here. */
const authorityOf = ({ host, members }, players) => {
    const playing = members.filter(
        ({ id, state }) => state === "here" && players.includes(id)
    );
    return (playing.find(({ id }) => id === host) ?? playing[0])?.id ?? "";
};

/** A party of `ids`, each with a match of their own and a link to the rest. */
function party(ids) {
    const members = ids.map((id, order) => ({ id, state: "here", order }));
    const handlers = Object.fromEntries(ids.map((id) => [id, {}]));
    const events = Object.fromEntries(ids.map((id) => [id, []]));
    const at = Object.fromEntries(ids.map((id) => [id, [50, 50]]));
    const matches = {};
    const wire = [];
    let time = 0;
    let made = 0;

    for (const id of ids) {
        const waiting = { events: [], state: undefined };
        const link = {
            get roster() {
                const host = members.find((m) => m.state === "here")?.id ?? "";
                return { self: id, host, members };
            },
            channel: {
                state: (data) => (waiting.state = data),
                event: (data, to) => waiting.events.push({ data, to }),
                pump() {
                    for (const { data, to } of waiting.events.splice(0))
                        wire.push({ from: id, data, to });
                    if (waiting.state !== undefined)
                        wire.push({ from: id, data: waiting.state });
                    waiting.state = undefined;
                },
                flush() {
                    this.pump();
                },
            },
            on(type, handler) {
                (handlers[id][type] ??= []).push(handler);
                return () => {};
            },
        };
        matches[id] = createMatch({
            rules,
            link,
            authorityOf,
            self: () => id,
            formats: ["duel"],
            solo: "solo",
            now: () => time,
            newId: () => `round-${id}-${++made}`,
            onEvent: ({ type }) => events[id].push(type),
        });
    }

    const tell = (id, type, value) =>
        (handlers[id][type] ?? []).forEach((handler) => handler(value));
    const isHere = (id) => members.find((m) => m.id === id).state === "here";
    function deliver() {
        for (const { from, data, to } of wire.splice(0)) {
            const packet = JSON.stringify(data);
            assert.ok(packet.length < PACKET - 20, "a packet fits the channel");
            for (const { id } of members)
                if (id !== from && isHere(id) && (!to || to === id))
                    tell(id, "match", { from, data: JSON.parse(packet) });
        }
    }
    return {
        matches,
        events,
        at,
        /** Run `seconds` of frames for everyone here, or just for `awake`. */
        run(seconds, awake = ids) {
            for (let t = 0; t < seconds - 1e-9; t += 0.1) {
                time += 100;
                for (const id of awake.filter(isHere)) {
                    const { round } = matches[id];
                    const claim = round && rules.claimAt(round, at[id]);
                    if (claim) matches[id].claim(claim);
                    matches[id].update(0.1);
                }
                deliver();
            }
        },
        drop(id) {
            const member = members.find((m) => m.id === id);
            member.state = "away";
            for (const other of ids)
                if (isHere(other)) tell(other, "dropped", { member });
        },
    };
}

/** `a` starts a round and `b` joins it. */
function duel(ids = ["a", "b"], duration = 60) {
    const room = party(ids);
    room.matches.a.start("duel", { seed: 1, duration });
    room.run(0.5);
    room.matches.b.start("duel", { seed: 2, duration });
    room.run(0.5);
    return room;
}

test("one member runs the round and the others join it in progress", () => {
    const { matches, events, at, run } = duel(["a", "b", "c"], 30);
    const { a, b, c } = matches;
    assert.equal(a.role, "authority");
    assert.equal(b.role, "guest");
    assert.equal(b.round.id, a.round.id);
    assert.deepEqual(events.a, ["joined"]);
    for (const match of [a, b])
        assert.deepEqual(match.report().players, ["a", "b"]);
    // `c` hears of it and is not in it.
    assert.equal(c.round, null);
    assert.equal(c.joinable().round.id, a.round.id);
    // `b` stands on the lit tile: `a` counts it, once, and `b` hears so.
    at.b = rules.centre(b.round.tile);
    run(0.3);
    assert.equal(a.round.scores.b, 1);
    assert.equal(b.round.scores.b, 1);
    at.b = [50, 50];
    // It ends for both, once each, with the same score.
    run(31);
    assert.deepEqual(events, { a: ["joined", "over"], b: ["over"], c: [] });
    assert.deepEqual(a.round.scores, b.round.scores);
    assert.equal(c.joinable(), null);
});

test("a guest drops: the round goes on without them", () => {
    const { matches, run, drop } = duel();
    const before = matches.a.report().progress;
    drop("b");
    run(2);
    assert.deepEqual(matches.a.report().players, ["a"]);
    assert.ok(matches.a.report().progress > before + 15);
});

test("the one running the round drops: another carries it on", () => {
    const { matches, events, at, run, drop } = duel(["a", "b", "c"]);
    matches.c.start("duel", {});
    run(1);
    const before = matches.b.report();
    drop("a");
    run(1);
    const { role, authority, players, progress } = matches.b.report();
    assert.deepEqual([role, authority], ["authority", "b"]);
    assert.deepEqual(players, ["b", "c"]);
    assert.ok(progress > before.progress + 5);
    assert.deepEqual(events.b, ["taken-over"]);
    // `c` follows `b` now, and its claims count there.
    assert.equal(matches.c.report().authority, "b");
    at.c = rules.centre(matches.c.round.tile);
    run(0.3);
    assert.equal(matches.b.round.scores.c, 1);
});

test("the one running the round goes silent: after three seconds, too", () => {
    const { matches, run } = duel();
    run(2.5, ["b"]);
    assert.equal(matches.b.role, "guest");
    run(1, ["b"]);
    assert.equal(matches.b.role, "authority");
    // It was only slow: the two become one round again.
    run(0.5);
    assert.deepEqual([matches.a.role, matches.b.role], ["authority", "guest"]);
});

test("they leave, or hide their tab: they hand the round on", () => {
    const left = duel();
    left.matches.a.leave();
    left.run(0.3);
    assert.equal(left.matches.a.round, null);
    assert.equal(left.matches.b.role, "authority");
    assert.deepEqual(left.matches.b.report().players, ["b"]);
    assert.deepEqual(left.matches.b.round.scores, { a: 0, b: 0 });

    const { matches, events, run } = duel();
    matches.a.away(true);
    run(5, ["b"]);
    assert.equal(matches.b.role, "authority");
    assert.deepEqual(matches.b.report().players, ["b"]);
    // Back: `b` keeps the round and gives them their place.
    matches.a.away(false);
    run(0.3);
    assert.deepEqual([matches.a.role, matches.b.role], ["guest", "authority"]);
    assert.deepEqual(matches.b.report().players, ["a", "b"]);
    assert.deepEqual(events.b, ["taken-over", "joined"]);
});

test("two start at once: it becomes one round", () => {
    const { matches, events, run } = party(["a", "b"]);
    matches.b.start("duel", { seed: 1 });
    matches.a.start("duel", { seed: 2 });
    run(0.5);
    // The host's goes on. `b` heard `merged`, to report under its id.
    assert.deepEqual([matches.a.role, matches.b.role], ["authority", "guest"]);
    assert.equal(matches.b.round.id, matches.a.round.id);
    assert.deepEqual(events.b, ["merged"]);
    assert.deepEqual(matches.a.report().players, ["a", "b"]);
});

test("a round alone is nobody else's business", () => {
    const { matches, at, run } = party(["a", "b"]);
    matches.a.start("solo", { seed: 4 });
    assert.equal(matches.a.versus, false);
    at.a = rules.centre(matches.a.round.tile);
    run(0.2);
    assert.equal(matches.a.round.scores.a, 1);
    assert.equal(matches.b.joinable(), null);
    // And a party's round starting meanwhile does not disturb it.
    matches.b.start("duel", { seed: 5 });
    run(0.5);
    assert.equal(matches.a.role, "solo");
});
