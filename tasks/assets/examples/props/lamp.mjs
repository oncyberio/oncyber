// A wall lamp: round back plate, an arm out from the wall, and a
// cone shade hanging from it. The back plate sits on z = 0, the lamp
// reaches toward +z.
export default ({ lathe, cylinder, box, join, at }) => {
    const plate = at(
        lathe(
            [
                [0, 0],
                [0.07, 0],
                [0.075, 0.01],
                [0.06, 0.025],
                [0, 0.025],
            ],
            24,
        ),
        [0, 0, 0],
        [90, 0, 0],
    );
    const arm = at(cylinder(0.012, 0.3, 12), [0, 0, 0.15], [90, 0, 0]);
    const elbow = at(box([0.04, 0.04, 0.04], { bevel: 0.006 }), [0, 0, 0.3]);
    const drop = at(cylinder(0.008, 0.08, 10), [0, -0.04, 0.3]);
    // Open cone, with a lip, both sides drawn.
    const shade = at(
        lathe(
            [
                [0.03, 0],
                [0.035, -0.005],
                [0.12, -0.13],
                [0.13, -0.14],
                [0.125, -0.145],
                [0.115, -0.135],
                [0.03, -0.01],
            ],
            24,
        ),
        [0, -0.07, 0.3],
    );
    const bulb = at(
        lathe(
            [
                [0, 0],
                [0.03, -0.02],
                [0.035, -0.06],
                [0.02, -0.09],
                [0, -0.095],
            ],
            16,
        ),
        [0, -0.09, 0.3],
    );
    return join(plate, arm, elbow, drop, shade, bulb);
};
