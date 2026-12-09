// A park bench: five seat slats and three back slats on two cast end
// frames (legs, seat rail and back post in one plate), armrests, and a
// stretcher tying the frames together. Stands on the origin, seat front
// toward +z.
export default ({ box, extrude, join, at }) => {
    // End frame drawn as [z, y], pushed 5 cm along x.
    const outline = [
        [0.26, 0],
        [0.26, 0.47],
        [-0.19, 0.47],
        [-0.27, 0.95],
        [-0.33, 0.95],
        [-0.25, 0.42],
        [-0.25, 0],
        [-0.19, 0],
        [-0.17, 0.36],
        [0.18, 0.36],
        [0.2, 0],
    ];
    // extrude draws in x-y; a quarter turn about y puts its x on -z.
    const frame = (x) =>
        at(
            extrude(
                outline.map(([z, y]) => [-z, y]),
                0.05,
                { bevel: 0.006 },
            ),
            [x, 0, 0],
            [0, 90, 0],
        );
    const arm = (x) =>
        join(
            at(box([0.07, 0.035, 0.5], { bevel: 0.008 }), [x, 0.68, 0.0]),
            at(box([0.04, 0.21, 0.04], { bevel: 0.005 }), [x, 0.57, 0.2]),
        );
    const seat = [-0.16, -0.08, 0, 0.08, 0.16].map((z) =>
        at(box([1.5, 0.035, 0.07], { bevel: 0.006 }), [0, 0.485, z + 0.04]),
    );
    // Back slats along the back posts' slope.
    const back = [0.62, 0.74, 0.86].map((y) =>
        at(
            box([1.5, 0.09, 0.025], { bevel: 0.006 }),
            [0, y, -0.19 - ((y - 0.47) * 0.08) / 0.48 + 0.035],
            [-9.5, 0, 0],
        ),
    );
    const stretcher = at(
        box([1.3, 0.05, 0.04], { bevel: 0.005 }),
        [0, 0.16, 0],
    );
    return join(
        frame(-0.68),
        frame(0.68),
        arm(-0.68),
        arm(0.68),
        stretcher,
        ...seat,
        ...back,
    );
};
