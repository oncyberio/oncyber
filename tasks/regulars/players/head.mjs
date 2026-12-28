// The round head of a person, and where it is on the sheet. On the head, `t`
// is how far down from the top of the skull a place is, x how far from the
// middle and z how far behind it, all in units of the avatar files.
import { add, clamp, curve, length, unit } from "./maths.mjs";

/** The skull: a ball, this far ahead of the neck. */
export const SKULL = 0.2193;
export const AHEAD = -0.006;
const HEART = [0, SKULL, AHEAD];
const fromHeart = ([x, t, z]) => [x, t - SKULL, z - AHEAD];

/** How far outside of the skull a place is. */
export const skull = (p) => length(fromHeart(p)) - SKULL;
/** The nearest place on the skull, or `deep` under it. */
export const onSkull = (p, deep = 0) =>
    add(HEART, unit(fromHeart(p)), SKULL - deep);
/** The place on the face that is seen at x and t from ahead. */
export const onFace = (x, t) => [
    x,
    t,
    AHEAD - Math.sqrt(Math.max(0, SKULL ** 2 - x ** 2 - (t - SKULL) ** 2)),
];
/** Seen from the heart of the skull: how far to the side, how far ahead. */
export const lying = (p) => {
    const [x, y, z] = fromHeart(p);
    const r = Math.hypot(x, y, z) || 1;
    return [Math.asin(clamp(Math.abs(x) / r)), Math.atan2(-z, -y)];
};
/** And the place that lies there, `high` over the skull. */
export const over = (side, ahead, high = 0) => {
    const r = SKULL + high;
    return [
        r * Math.sin(side),
        SKULL - r * Math.cos(side) * Math.cos(ahead),
        AHEAD - r * Math.cos(side) * Math.sin(ahead),
    ];
};

// Half the head is painted, for both sides: the skull from the middle of the
// face round to the back of the head, under it the beard, then the hair or,
// all the way round, the crown.
export const STRIP = { x: 707, width: 312 };
export const BANDS = {
    skull: { y: 4, height: 166 },
    beard: { y: 176, height: 148 },
    hair: { y: 330, height: 148 },
    wall: { y: 330, height: 92 },
    rim: { y: 428, height: 16 },
    inside: { y: 450, height: 28 },
};
export const texel = (band, u, v) => [
    STRIP.x + clamp(u) * STRIP.width,
    BANDS[band].y + clamp(v) * BANDS[band].height,
];
/** Round from ahead (0) to behind (1), with more room for what is ahead. */
export const round = curve([
    [0, 0],
    [Math.PI / 2, 0.68],
    [Math.PI, 1],
]);
/** Down the skull from its top (0) to below (1), with more for the face. */
export const downward = curve([
    [0, 0],
    [0.9, 0.17],
    [2.0, 0.8],
    [Math.PI, 1],
]);
