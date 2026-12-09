// A wooden shipping crate: plank sides inside a frame of thicker boards,
// a diagonal brace on each face. 0.8 m cube, standing on the origin.
export default ({ box, join, at }) => {
    const S = 0.8;
    const h = S / 2;
    const t = 0.025; // plank thickness
    const parts = [];
    // Planks: four per face, small gaps between.
    const planks = (normalAxis, sign) => {
        for (let i = 0; i < 4; i++) {
            const along = -h + 0.1 + i * 0.2;
            const size = [S - 0.02, S - 0.02, S - 0.02];
            size[normalAxis] = t;
            const runs = normalAxis === 1 ? 2 : 1; // planks run horizontally
            size[runs] = 0.185;
            const pos = [0, h, 0];
            pos[normalAxis] += sign * (h - t / 2) - (normalAxis === 1 ? h : 0);
            if (normalAxis === 1) pos[1] = sign > 0 ? S - t / 2 : t / 2;
            pos[runs] += along;
            parts.push(at(box(size, { bevel: 0.004 }), pos));
        }
    };
    for (const s of [-1, 1]) {
        planks(0, s);
        planks(2, s);
        planks(1, s);
    }
    // Frame boards along every edge, proud of the planks.
    const f = 0.07;
    const d = 0.03;
    for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
            parts.push(
                at(box([f, S, d], { bevel: 0.006 }), [
                    sx * (h - f / 2),
                    h,
                    sz * (h + d / 2),
                ]),
                at(box([d, S, f], { bevel: 0.006 }), [
                    sx * (h + d / 2),
                    h,
                    sz * (h - f / 2),
                ]),
            );
        }
    for (const sy of [0, 1])
        for (const s of [-1, 1]) {
            const y = sy ? S - f / 2 : f / 2;
            parts.push(
                at(box([S, f, d], { bevel: 0.006 }), [0, y, s * (h + d / 2)]),
                at(box([d, f, S], { bevel: 0.006 }), [s * (h + d / 2), y, 0]),
            );
        }
    // Diagonal braces on the four sides.
    const brace = Math.hypot(S - 2 * f, S - 2 * f);
    for (const s of [-1, 1]) {
        parts.push(
            at(
                box([brace, f, d], { bevel: 0.006 }),
                [0, h, s * (h + d / 2)],
                [0, 0, 45],
            ),
            at(
                box([d, f, brace], { bevel: 0.006 }),
                [s * (h + d / 2), h, 0],
                [45, 0, 0],
            ),
        );
    }
    return join(...parts);
};
