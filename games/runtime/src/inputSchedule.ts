/**
 * A local transmission policy. All fields are in simulation ticks except hz.
 * Leave fullWindow off when supporting older rb1 receivers.
 */
export interface InputSchedule {
    hz: 60 | 120;
    /** Maximum number of stable ticks between submissions to the channel. */
    heartbeat: number;
    /** Consecutive ticks of urgent transmission after each change. */
    burst: number;
    /** Minimum number of repeated samples when stable. */
    tail: number;
    /** Only for matches where all peers opt in to 250 ms input history. */
    fullWindow?: boolean;
}

export function createInputSchedule(schedule: InputSchedule, hz: number) {
    if (!schedule || typeof schedule !== "object")
        throw new Error("ROLLBACK_SCHEDULE_INVALID");
    const { heartbeat, burst, tail } = schedule;
    const repeat = hz / 5;
    const full = schedule.fullWindow ?? false;
    const window = hz / 4;
    const mask = (1 << window) - 1;
    // Reserve a final submission one render frame before a single-tick
    // tap disappears from the batch. A 120 Hz update can consume two bits.
    const reserve = hz === 60 ? 1 << (window - 2) : 3 << (window - 3);
    let changes = 0;
    if (
        (schedule.fullWindow !== undefined &&
            typeof schedule.fullWindow !== "boolean") ||
        schedule.hz !== hz ||
        (hz !== 60 && hz !== 120) ||
        ![heartbeat, burst, tail].every(Number.isInteger) ||
        heartbeat < 1 ||
        heartbeat > hz / 10 ||
        burst < 1 ||
        burst > repeat ||
        tail < 1 ||
        tail > repeat
    )
        throw new Error("ROLLBACK_SCHEDULE_INVALID");
    let last = -1;
    let change = 0;
    let queued = -Infinity;
    // Call for EVERY step, even if a render frame advances several times.
    // The final submission must cover any edges within the same update.
    return (tick: number, value: number, submit: boolean) => {
        if (full) changes = ((changes << 1) | Number(value !== last)) & mask;
        if (value !== last) {
            last = value;
            change = tick;
        }
        if (!submit) return 0;
        const age = tick - change;
        const tap = (changes & (changes << 1) & reserve) !== 0;
        const urgent = age < burst || change > queued || tap;
        if (!urgent && tick - queued < heartbeat) return 0;
        const gap = tick - queued;
        queued = tick;
        // Ship all changes still recoverable at the receiver. Stable
        // prefixes can be dropped. The 30-bit mask covers 120 Hz too.
        if (full)
            return Math.min(
                window,
                Math.max(tail, gap, 32 - Math.clz32(changes))
            );
        if (urgent || gap >= repeat) return repeat;
        // Even after a burst, carry the most recent edge while it fits.
        return Math.min(
            repeat,
            Math.max(gap, tail, age < repeat ? age + 1 : 0)
        );
    };
}

// A timely packet may include a missing older press. In opt-in matches,
// allow 50 ms of transit for the redundant prefix only. Never cross a
// checkpoint boundary, even if its reliable packet is still in flight.
export function inputCutoff(tick: number, hz: number, fullWindow: boolean) {
    const regular = tick - hz / 4;
    if (!fullWindow) return regular;
    const finalized = Math.floor(regular / (hz / 2)) * (hz / 2);
    return Math.max(finalized, regular - hz / 20);
}
