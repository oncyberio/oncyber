// The rules of one small game, as plain data and pure functions: a tile of
// the floor lights up, the first player to stand on it scores, and a tile
// nobody reaches in time is the floor's. No renderer and no page here, so
// any member of a party can run a round, another can carry it on from a
// snapshot, and a test can play a whole one (test/round.test.js).
//
// match.js runs any rules with these eight functions: create, step, claim,
// join, leave, playing, snapshot and read. What a round holds is up to
// them, as long as it has `id`, `elapsed`, `duration` and `over`.

/** Seconds a round lasts, and seconds a lit tile waits for someone. */
export const ROUND_SECONDS = 60;
export const TILE_SECONDS = 6;
/** The floor's tiles: metres a side, and how many each way are played on. */
export const TILE = 5;
export const ACROSS = 4;
/** Places in a round: a whole party. */
const SEATS = 8;

/** The middle of tile 0 to 15, as [x, z] in metres. */
export const centre = (tile) => [
    ((tile % ACROSS) - (ACROSS - 1) / 2) * TILE,
    (Math.floor(tile / ACROSS) - (ACROSS - 1) / 2) * TILE,
];

/**
 * A new round. `players` are ids: the roster's in a party. The same `seed`
 * lights the same tiles.
 */
export function create({ id, seed, duration = ROUND_SECONDS, players }) {
    const round = {
        id,
        seed: seed >>> 0,
        duration,
        elapsed: 0,
        over: false,
        // The lit tile, the second it lit, and how many have lit so far:
        // the number a player claims it by.
        tile: 0,
        since: 0,
        lit: 0,
        /** Tiles nobody reached: the floor's score. */
        missed: 0,
        scores: Object.fromEntries(players.map((player) => [player, 0])),
        /** Who left. Their score stays. */
        gone: [],
    };
    light(round);
    return round;
}

/** Light another tile. A member who takes the round over lights the same. */
function light(round) {
    const others = ACROSS * ACROSS - 1;
    const step = 1 + Math.floor(random(round.seed + round.lit) * others);
    round.tile = (round.tile + step) % (others + 1);
    round.since = round.elapsed;
    round.lit++;
}

/** 0 to 1, always the same for the same `seed` (mulberry32). */
function random(seed) {
    let t = Math.imul(seed + 1, 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Move the round on. */
export function step(round, seconds) {
    if (round.over || !(seconds > 0)) return;
    round.elapsed = Math.min(round.duration, round.elapsed + seconds);
    if (round.elapsed >= round.duration) round.over = true;
    else if (round.elapsed - round.since >= TILE_SECONDS) {
        round.missed++;
        light(round);
    }
}

/** What someone standing at [x, z] may claim: the lit tile, or null. */
export function claimAt(round, [x, z]) {
    const [toX, toZ] = away(round, [x, z]);
    const on = Math.max(Math.abs(toX), Math.abs(toZ)) < TILE / 2;
    return on && !round.over ? round.lit : null;
}

/**
 * `player` says they stand on lit tile number `lit`. True when it counts:
 * the first to say so, once. The claim names the tile, so it is safe to
 * send again and too late once another is lit.
 */
export function claim(round, player, lit) {
    if (round.over || lit !== round.lit || !playing(round).includes(player))
        return false;
    round.scores[player]++;
    light(round);
    return true;
}

/** Someone joins, from zero, or comes back to the score they had. */
export function join(round, player) {
    const known = Object.hasOwn(round.scores, player);
    if (round.over) return false;
    if (!known && Object.keys(round.scores).length >= SEATS) return false;
    if (!known) round.scores[player] = 0;
    round.gone = round.gone.filter((id) => id !== player);
    return true;
}

/** Someone left or dropped: the round goes on without them. */
export function leave(round, player) {
    if (playing(round).includes(player)) round.gone.push(player);
}

/** Who is playing now. */
export const playing = (round) =>
    Object.keys(round.scores).filter((id) => !round.gone.includes(id));

/** The whole round as a few rounded numbers, for the match channel. */
export const snapshot = (round) => [
    round.id,
    round.seed,
    round.duration,
    tenths(round.elapsed),
    round.over ? 1 : 0,
    round.tile,
    tenths(round.since),
    round.lit,
    round.missed,
    Object.entries(round.scores).map(([id, score]) => [
        id,
        score,
        round.gone.includes(id) ? 1 : 0,
    ]),
];
const tenths = (seconds) => Math.round(seconds * 10);

/**
 * A snapshot back into a round, or null. It comes from another player's
 * browser, so nothing in it is trusted: every number is held to its range
 * and `knows(id)` says who is in the room.
 */
export function read(value, knows = () => true) {
    if (!Array.isArray(value) || value.length !== 10) return null;
    const [id, seed, duration, elapsed, over, tile, since, lit, missed] = value;
    const scores = value[9];
    if (typeof id !== "string" || !/^[\w-]{6,64}$/.test(id)) return null;
    if (!Array.isArray(scores)) return null;
    const round = {
        id,
        seed: whole(seed, 0xffffffff),
        duration: Math.max(1, whole(duration, 3600)),
        elapsed: 0,
        over: over === 1,
        tile: whole(tile, ACROSS * ACROSS - 1),
        since: 0,
        lit: whole(lit, 1e6),
        missed: whole(missed, 1e6),
        scores: {},
        gone: [],
    };
    round.elapsed = whole(elapsed, round.duration * 10) / 10;
    round.since = whole(since, round.elapsed * 10) / 10;
    for (const entry of scores.slice(0, SEATS)) {
        const [player, score, gone] = Array.isArray(entry) ? entry : [];
        if (typeof player !== "string" || !player || !knows(player)) continue;
        round.scores[player] = whole(score, 1e6);
        if (gone === 1) round.gone.push(player);
    }
    return round;
}
const whole = (value, most) =>
    Number.isFinite(value) ? Math.floor(Math.max(0, Math.min(most, value))) : 0;

/**
 * What a finished round reports (docs/games/results.md), or null for
 * someone who left it. Everyone who played is a side of one, in id order,
 * so every member's page reports the same teams. A round played alone is
 * against the floor, whose score is the tiles nobody reached.
 */
export function result(round, { format, self, name }) {
    if (!round.over || !playing(round).includes(self)) return null;
    const teams = Object.keys(round.scores)
        .sort()
        .map((id) => ({
            score: round.scores[id],
            players: [
                { id, name: name(id), kind: id === self ? "self" : "peer" },
            ],
        }));
    if (teams.length < 2)
        teams.push({
            score: round.missed,
            players: [{ id: "cpu-floor", name: "The floor", kind: "cpu" }],
        });
    const best = Math.max(...teams.map((team) => team.score));
    const first = teams.filter((team) => team.score === best);
    return {
        format,
        teams,
        winner: first.length === 1 ? teams.indexOf(first[0]) : null,
    };
}

/**
 * Which way to walk to the lit tile, for a round with nobody at the
 * controls: the check's, or a test's. -z is forward.
 */
export function wayToTile(round, position) {
    const [x, z] = away(round, position);
    const far = Math.hypot(x, z);
    return far < 0.5
        ? { strafe: 0, forward: 0 }
        : { strafe: x / far, forward: z / far };
}

/** From a position to the middle of the lit tile, in metres. */
function away(round, [x, z]) {
    const [toX, toZ] = centre(round.tile);
    return [toX - x, toZ - z];
}
