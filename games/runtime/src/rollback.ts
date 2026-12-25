/**
 * Fixed-step prediction for small, deterministic matches. Each participant
 * sends just their own buttons. The host periodically confirms a position
 * too old to rewind. See docs/games/rollback.md for the trust boundary.
 */
import {
    MATCH_MAX_BYTES,
    packetBytes,
    type MatchChannel,
    type MatchPacket,
} from "./match.ts";
import type { Matchmaker } from "./matchmaking.ts";

export interface RollbackRules<State> {
    /** Same compact JSON position on every machine, including the RNG. */
    initial: State;
    /** Check the entire position before accepting it from the host. */
    isState(value: unknown): boolean;
    /** Pure, fixed-step rules. Inputs are in the original seat order. */
    step(state: State, inputs: readonly number[], tick: number): State;
    /** Packed buttons / quantized axes, from 0 (idle) through this number. */
    maxInput: number;
    hz?: 60 | 120;
}

export interface RollbackOptions<State> extends RollbackRules<State> {
    round: string;
    players: readonly string[];
    self: string;
    /** Read from the room roster, never from a packet. */
    authority(): string;
    channel: Pick<MatchChannel, "state" | "event">;
    /** A returning player can start at the room's current tick. */
    startTick?: number;
}

const TAG = "rb1";
const MAX_TICK = 0x7fffffff;
const inRange = (value: number, low: number, high: number) =>
    Number.isInteger(value) && value >= low && value <= high;

export function createRollback<State>(options: RollbackOptions<State>) {
    const { self, channel, round, maxInput, hz = 60, authority } = options;
    const players = [...options.players];
    const seat = players.indexOf(self);
    const startTick = options.startTick ?? 0;
    let tick = startTick;
    if (
        (hz !== 60 && hz !== 120) ||
        !inRange(tick, 0, MAX_TICK) ||
        !inRange(maxInput, 1, 0xffffffff) ||
        typeof round !== "string" ||
        !/^[\w.:-]{1,96}$/.test(round) ||
        seat < 0 ||
        players.length > 8 ||
        players.some((id) => !id || typeof id !== "string" || id.length > 64) ||
        new Set(players).size !== players.length
    )
        throw new Error("ROLLBACK_OPTIONS_INVALID");

    // Keep the same time budgets at both step rates. At the channel's
    // normal 30 Hz, each sample travels in about six consecutive packets.
    const repeat = hz / 5;
    const window = hz / 4;
    const history = hz * 2;
    const stats = {
        rollbacks: 0,
        replayed: 0,
        verified: 0,
        corrections: 0,
        rejected: 0,
    };
    const validInput = (n: number) => inRange(n, 0, maxInput);
    const checkpoint = (at: number, text: string) => [TAG, round, at, text];
    function save(state: State) {
        const text = JSON.stringify(state);
        if (
            typeof text !== "string" ||
            text.length > MATCH_MAX_BYTES ||
            packetBytes([
                Number.MAX_SAFE_INTEGER,
                1,
                checkpoint(MAX_TICK, text),
            ]) > MATCH_MAX_BYTES
        )
            throw new Error("ROLLBACK_STATE_SIZE");
        if (!options.isState(JSON.parse(text)))
            throw new Error("ROLLBACK_STATE_INVALID");
        return text;
    }

    // Store exact JSON at each step, so even games that reuse objects
    // cannot mutate an older position. Each seat writes its own column.
    const initial = save(options.initial);
    let state: State = JSON.parse(initial);
    const positions = new Map<number, string>([[tick, initial]]);
    const samples = new Map<number, number[]>();
    let dirty = Infinity;
    let confirmed = -1;
    let pending: { from: string; at: number; text: string } | null = null;
    let accumulator = 0;

    function previous(at: number, index: number) {
        for (let i = at; i > at - window; i--) {
            const value = samples.get(i)?.[index];
            if (value !== undefined) return i;
        }
        return -Infinity;
    }

    function buttons(at: number, index: number) {
        return samples.get(previous(at, index))?.[index] ?? 0;
    }

    function simulate(at: number) {
        const inputs = players.map((_, index) => buttons(at, index));
        state = options.step(state, inputs, at);
        positions.set(at, save(state));
    }

    function replay(after: number, text: string) {
        state = JSON.parse(text);
        for (let at = after + 1; at <= tick; at++) simulate(at);
        stats.replayed += tick - after;
    }

    function reconcile() {
        // Coalesce every arrival since the last render frame. No input is
        // sampled and no packet or presentation effect is emitted in replay.
        if (dirty <= tick) {
            replay(dirty - 1, positions.get(dirty - 1)!);
            dirty = Infinity;
            stats.rollbacks++;
        }
        const check = pending;
        pending = null;
        if (!check || check.from !== authority()) return;
        confirmed = check.at;
        if (positions.get(check.at) === check.text) stats.verified++;
        else {
            positions.set(check.at, check.text);
            replay(check.at, check.text);
            stats.corrections++;
        }
    }

    function accept({ from, data, kind: delivery, seq }: MatchPacket) {
        const index = players.indexOf(from);
        if (
            index < 0 ||
            index === seat ||
            !Array.isArray(data) ||
            data.length !== 4 ||
            data[0] !== TAG ||
            data[1] !== round ||
            !Number.isSafeInteger(seq) ||
            seq < 1
        )
            return false;
        const [, , at, value] = data;
        if (delivery === "event") {
            // No clock jumps, unbounded catch-up or old-host corrections.
            if (
                from !== authority() ||
                !inRange(
                    at,
                    Math.max(0, tick - history + 1, confirmed + 1),
                    tick
                ) ||
                (pending && pending.from === from && at <= pending.at) ||
                typeof value !== "string" ||
                value.length > MATCH_MAX_BYTES
            )
                return false;
            try {
                // Require the same canonical, sendable JSON we produce.
                if (save(JSON.parse(value)) !== value) return false;
            } catch {
                return false;
            }
            pending = { from, at, text: value };
            return true;
        }
        if (
            delivery !== "state" ||
            !inRange(at, Math.max(1, tick - window + 1), tick + window) ||
            !Array.isArray(value) ||
            !inRange(value.length, 1, Math.min(at, repeat))
        )
            return false;
        for (const n of value) if (!validInput(n)) return false;
        if (packetBytes([seq, 0, data]) > MATCH_MAX_BYTES) return false;
        // First accepted input wins, including when a later packet repeats
        // a different value. Only a missing frame can be filled in.
        let changed = false;
        for (let i = 0; i < value.length; i++) {
            const t = at - value.length + 1 + i;
            if (t <= confirmed || t <= tick - window) continue;
            const row = samples.get(t) ?? [];
            if (row[index] !== undefined) continue;
            if (t <= startTick && !positions.has(t - 1)) {
                // A repeated batch can begin before the rejoin position.
                // Its held buttons still affect the first step we ran.
                if (tick > startTick) dirty = Math.min(dirty, startTick + 1);
            } else if (t <= tick) {
                // Even unchanged held buttons may have expired in a later
                // prediction. Replay the first step that could have changed.
                const last = previous(t, index);
                const held = samples.get(last)?.[index] ?? 0;
                if (held !== value[i]) dirty = Math.min(dirty, t);
                else if (held && last + window <= tick)
                    dirty = Math.min(dirty, last + window);
            }
            row[index] = value[i];
            samples.set(t, row);
            changed = true;
        }
        return changed;
    }

    return {
        stats,
        get tick() {
            return tick;
        },
        get state(): Readonly<State> {
            return state;
        },
        /** Read after update() for irreversible decisions. */
        get checkpoint(): { tick: number; state: State } | null {
            const text = positions.get(confirmed);
            return text === undefined
                ? null
                : { tick: confirmed, state: JSON.parse(text) };
        },
        /** Feed packets from the party link or table here. */
        receive(packet: MatchPacket) {
            const ok = accept(packet);
            if (!ok) stats.rejected++;
            return ok;
        },
        /** Call once per frame before pumping the channel. */
        update(
            seconds: number,
            sample: (tick: number) => number
        ): Readonly<State> {
            if (!Number.isFinite(seconds) || seconds < 0)
                throw new Error("ROLLBACK_DELTA_INVALID");
            reconcile();
            accumulator += Math.min(seconds, 0.1) * hz;
            const steps = Math.floor(accumulator + 1e-9);
            accumulator -= steps;
            for (let i = 0; i < steps; i++) {
                const value = sample(tick + 1);
                if (!validInput(value))
                    throw new Error("ROLLBACK_INPUT_INVALID");
                tick++;
                const row = samples.get(tick) ?? [];
                row[seat] = value;
                samples.set(tick, row);
                simulate(tick);
                positions.delete(tick - history);
                samples.delete(tick - history - window);
                // Only confirm finalized ticks. Late buttons cannot revise
                // the host's decision after it has gone out.
                const at = tick - window;
                if (at > 0 && at % (hz / 2) === 0 && authority() === self) {
                    const text = positions.get(at);
                    if (text !== undefined) {
                        channel.event(checkpoint(at, text));
                        confirmed = at;
                    }
                }
            }
            if (steps) {
                const batch = [];
                for (let t = tick; t > tick - repeat; t--) {
                    const value = samples.get(t)?.[seat];
                    if (value === undefined) break;
                    batch.push(value);
                }
                channel.state([TAG, round, tick, batch.reverse()]);
            }
            return state;
        },
    };
}

/** Use from the matchmaker's start handler. Keep calling table.update(). */
export function createTableRollback<State>(
    table: Matchmaker,
    rules: RollbackRules<State> & {
        /** Original seat IDs in order. Required after tick zero. */
        players?: readonly string[];
    }
) {
    const { self, members, table: id, seed, phase } = table.state;
    if (phase !== "playing") throw new Error("ROLLBACK_TABLE_INACTIVE");
    const startTick = Math.floor((table.elapsed() * (rules.hz ?? 60)) / 1000);
    // The table removes departed seats. Only the original roster can tell
    // a returning player which input columns those seats occupied.
    if (startTick > 0 && !rules.players)
        throw new Error("ROLLBACK_PLAYERS_REQUIRED");
    const players = rules.players ?? members.map((m) => m.id);
    if (
        !Array.isArray(players) ||
        players.length < table.state.min ||
        players.length > table.state.max ||
        (startTick === 0 && players.length !== members.length)
    )
        throw new Error("ROLLBACK_PLAYERS_INVALID");
    let previousSeat = -1;
    for (const member of members) {
        const seat = players.indexOf(member.id);
        if (seat <= previousSeat) throw new Error("ROLLBACK_PLAYERS_INVALID");
        previousSeat = seat;
    }
    const game = createRollback({
        ...rules,
        self,
        players,
        round: id + ":" + seed,
        authority: () => table.state.host,
        channel: table.channel,
        startTick,
    });
    const dispose = table.on("data", (packet) => {
        if (
            table.state.members.some(
                (m) => m.id === packet.from && m.state === "here"
            )
        )
            game.receive(packet);
    });
    return Object.assign(game, { dispose });
}
