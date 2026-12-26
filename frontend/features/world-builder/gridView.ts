// Shared by the stage and the editor. This module stays free of the renderer
// so even a late 3D download follows exactly the same camera path.
export const gridView = {
    pitch: Math.atan(1 / Math.SQRT2) / 2,
    yaw: Math.PI / 8,
    height: 7.5,
    target: 1.45,
    fov: 68,
    far: 900,
};

const lens = 0.5 / Math.tan((gridView.fov * Math.PI) / 360);

export function gridDistance(aspect: number, height = gridView.height) {
    return (height * lens) / Math.min(1, aspect);
}

// Start at eye level, then rise to halfway between level and isometric.
// Dolly back with a fixed wide lens so the hills stay in view. Interpolating
// the projected size avoids a rush at the start of the move.
export function gridApproach(aspect: number, progress: number) {
    const near = 1 - progress;
    return {
        pitch: gridView.pitch * progress,
        target: gridView.target + (1.05 - gridView.target) * near,
        distance: gridDistance(aspect, gridView.height / (1 + 1.5 * near)),
    };
}

// Project the player's upright axis as fractions of the glass height.
export function gridPortrait(aspect: number, progress: number, height: number) {
    const { pitch, target, distance } = gridApproach(aspect, progress);
    const vertical = lens * Math.cos(pitch);
    const depth = Math.sin(pitch);
    const below = (vertical * target) / (distance + depth * target);
    const above =
        (vertical * (height - target)) / (distance - depth * (height - target));
    return { feet: 0.5 + below, height: below + above };
}
