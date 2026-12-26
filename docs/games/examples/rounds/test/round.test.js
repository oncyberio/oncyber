// The rules, played out without a browser: `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as rules from "../src/round.js";

const { TILE_SECONDS, centre, claim, claimAt, step } = rules;

const make = (settings = {}) =>
    rules.create({ id: "round-1", seed: 7, players: ["a"], ...settings });
const play = (round, seconds) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.1) step(round, 0.1);
    return round;
};

test("the first to stand on the lit tile scores, once", () => {
    const round = make({ players: ["a", "b"] });
    const at = centre(round.tile);
    assert.equal(claimAt(round, [100, 100]), null);
    const lit = claimAt(round, at);
    assert.equal(lit, round.lit);
    assert.equal(claim(round, "a", lit), true);
    // Too late, twice, or not playing.
    assert.equal(claim(round, "b", lit), false);
    assert.equal(claim(round, "a", lit), false);
    assert.equal(claim(round, "stranger", round.lit), false);
    assert.deepEqual(round.scores, { a: 1, b: 0 });
    // Another tile is lit, somewhere else.
    assert.notDeepEqual(centre(round.tile), at);
    assert.equal(claimAt(round, at), null);
});

test("a tile nobody reaches is the floor's, and the round ends once", () => {
    const round = play(make({ duration: 30 }), TILE_SECONDS + 0.05);
    assert.equal(round.missed, 1);
    play(round, 30);
    assert.equal(round.over, true);
    assert.equal(round.elapsed, 30);
    const { missed } = round;
    play(round, 30);
    assert.equal(round.missed, missed);
    assert.equal(claim(round, "a", round.lit), false);
});

test("joining starts from zero, and leaving keeps the score", () => {
    const round = make();
    claim(round, "a", round.lit);
    assert.equal(rules.join(round, "b"), true);
    assert.equal(round.scores.b, 0);
    rules.leave(round, "a");
    assert.deepEqual(rules.playing(round), ["b"]);
    assert.equal(claim(round, "a", round.lit), false);
    assert.equal(rules.join(round, "a"), true);
    assert.equal(round.scores.a, 1);
    for (let i = 0; i < 20; i++) rules.join(round, `more-${i}`);
    assert.equal(rules.playing(round).length, 8);
});

test("another member can carry a round on from its snapshot", () => {
    const round = play(make({ players: ["a", "b"], duration: 40 }), 9);
    claim(round, "b", round.lit);
    rules.leave(round, "a");
    const sent = JSON.stringify(rules.snapshot(round));
    assert.ok(sent.length < 400);
    const copy = rules.read(JSON.parse(sent));
    assert.deepEqual(copy.scores, { a: 0, b: 1 });
    assert.deepEqual(copy.gone, ["a"]);
    assert.ok(Math.abs(copy.elapsed - round.elapsed) < 0.06);
    // The same tiles light from here on.
    for (let i = 0; i < 6; i++) {
        assert.equal(copy.tile, round.tile);
        claim(round, "b", round.lit);
        claim(copy, "b", copy.lit);
    }
});

test("a snapshot from the network is not trusted", () => {
    const [, ...rest] = rules.snapshot(make());
    assert.equal(rules.read(null), null);
    assert.equal(rules.read(["round-1"]), null);
    assert.equal(rules.read(["<b>round</b>", ...rest]), null);
    const wild = rules.read(
        [
            "round-1",
            -5,
            1e9,
            Infinity,
            "yes",
            99,
            "x",
            1e99,
            NaN,
            [["a", 1e99, 0], ["stranger", 5, 0], [7, 1], "x", ["", 1]],
        ],
        (id) => id === "a"
    );
    assert.deepEqual(wild, {
        id: "round-1",
        seed: 0,
        duration: 3600,
        elapsed: 0,
        over: false,
        tile: 15,
        since: 0,
        lit: 1e6,
        missed: 0,
        scores: { a: 1e6 },
        gone: [],
    });
});

test("one result, with the same sides on every page", () => {
    const name = (id) => id.toUpperCase();
    const of = (round, self) =>
        rules.result(round, { format: "duel", self, name });
    const round = make({ players: ["b", "a"], duration: 5 });
    claim(round, "b", round.lit);
    assert.equal(of(round, "a"), null);
    play(round, 5.1);
    const [mine, theirs] = [of(round, "a"), of(round, "b")];
    for (const { teams, winner } of [mine, theirs]) {
        assert.deepEqual(
            teams.map((team) => [team.players[0].name, team.score]),
            [
                ["A", 0],
                ["B", 1],
            ]
        );
        assert.equal(winner, 1);
    }
    assert.equal(mine.teams[0].players[0].kind, "self");
    assert.equal(theirs.teams[0].players[0].kind, "peer");
    // Someone who left reports nothing.
    rules.leave(round, "a");
    assert.equal(of(round, "a"), null);
    // Alone, the other side is the floor. A tie has no winner.
    const alone = of(play(make({ duration: 13 }), 13.1), "a");
    assert.deepEqual(alone.teams[1], {
        score: 2,
        players: [{ id: "cpu-floor", name: "The floor", kind: "cpu" }],
    });
    assert.equal(alone.winner, 1);
    assert.equal(of(play(make({ duration: 3 }), 3.1), "a").winner, null);
});

test("nobody at the controls still finds the tile", () => {
    const round = make({ duration: 600 });
    const at = [0, 9];
    for (let i = 0; i < 300 && !claimAt(round, at); i++) {
        const way = rules.wayToTile(round, at);
        at[0] += way.strafe * 0.1;
        at[1] += way.forward * 0.1;
    }
    assert.equal(claimAt(round, at), round.lit);
});
