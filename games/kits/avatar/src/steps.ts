/** Blend a continuous value at the time of the picture. */
export const between = (from: number, to: number, fraction: number) =>
    from + (to - from) * fraction;

/**
 * Draw one simulation step behind, so both ends of every blend are known.
 * Supply a fresh, immutable snapshot after each step. Keep discrete values
 * (a jump starting, a foot making contact) on the earlier snapshot.
 * Reset the pair on a cut, respawn or teleport.
 */
export function createSteps<T>(initial: T, seconds = 1 / 60) {
    if (!Number.isFinite(seconds) || seconds <= 0)
        throw new RangeError("Expected a positive step duration");
    let past = initial,
        current = initial,
        remainder = 0;
    return {
        reset(value: T) {
            past = current = value;
            remainder = 0;
        },
        /** The caller controls whether to cap elapsed time after a pause. */
        draw(elapsed: number, advance: (dt: number) => T) {
            if (!Number.isFinite(elapsed) || elapsed < 0)
                throw new RangeError("Expected finite elapsed seconds");
            const count = Math.floor((remainder + elapsed) / seconds + 1e-9);
            if (!Number.isSafeInteger(count))
                throw new RangeError("Too many steps in one frame");
            remainder += elapsed;
            for (let i = 0; i < count; i++) {
                const next = advance(seconds);
                past = current;
                current = next;
                remainder = Math.max(0, remainder - seconds);
            }
            return { past, current, fraction: remainder / seconds };
        },
    };
}
