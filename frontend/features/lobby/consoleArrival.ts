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
