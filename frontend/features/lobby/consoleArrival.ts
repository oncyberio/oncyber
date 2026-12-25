/** Match the framing of the stage at the end of its orbit. The subject's
 * feet sit at 82% and the vertical field of view is the lobby camera's. */
export function consoleArrival(
    elapsed: number,
    modelHeight: number,
    fov: number,
    portrait: boolean
) {
    const t = Math.max(0, Math.min(1, elapsed / 1.18));
    const blend = 1 - t * t * (3 - 2 * t);
    const fraction = portrait ? 0.61 : 0.66;
    const height = Math.max(0.5, Math.min(4, modelHeight || 1.8));
    return {
        blend,
        distance: height / (fraction * 2 * Math.tan((fov * Math.PI) / 360)),
        focus: (height * 0.32) / fraction,
    };
}

/** The first rendered frame is underneath the console. Start with one
 * pixel per CSS pixel and earn the higher resolution after the handoff.
 * A single long shader compile must not permanently lower image quality. */
export function consoleResolution(native: number, high: number) {
    let ratio = Math.min(native, 1);
    let fast = 0;
    let slow = 0;
    let ceiling = high;
    return (interval: number, settled: boolean) => {
        if (interval <= 0) return ratio;
        fast = settled && interval < 20 ? fast + 1 : 0;
        slow = interval > 50 ? slow + 1 : 0;
        if (slow >= 5) {
            ceiling = Math.min(ceiling, ratio);
            ratio = Math.max(Math.min(0.65, native), ratio * 0.65);
            slow = 0;
        } else if (fast >= 36) {
            ratio = Math.min(ceiling, ratio < native ? native : high);
            fast = 0;
        }
        return ratio;
    };
}
