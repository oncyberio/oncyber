// A wall lamp: a round back plate, a gooseneck arm out from the wall, a
// cone shade hanging from it and a glowing bulb inside. The back plate
// sits on z = 0, the lamp reaches toward +z.
export default ({ lathe, tube, ball, glow, join, at }) => {
    // Turned profiles are [radius, y]; the plate is turned to face +z.
    const plate = at(
        lathe([
            [0, 0],
            [0.075, 0],
            [0.08, 0.006],
            [0.08, 0.014],
            [0.07, 0.022],
            [0.03, 0.026],
            [0.024, 0.05],
            [0, 0.05],
        ]),
        [0, 0, 0],
        [90, 0, 0]
    );
    const arm = tube(
        [
            [0, 0, 0.04],
            [0, 0.01, 0.14],
            [0, 0.07, 0.25],
            [0, 0.08, 0.31],
            [0, 0.04, 0.35],
            [0, -0.01, 0.35],
        ],
        0.011
    );
    // The shade, outside then back up the inside, so it has thickness.
    const shade = at(
        lathe(
            [
                [0, 0.032],
                [0.02, 0.032],
                [0.024, 0.028],
                [0.026, 0.0],
                [0.04, -0.012],
                [0.135, -0.13],
                [0.142, -0.133],
                [0.142, -0.139],
                [0.134, -0.139],
                [0.038, -0.02],
                [0, -0.02],
            ],
            48
        ),
        [0, -0.03, 0.35]
    );
    const bulb = glow(at(ball(0.032), [0, -0.105, 0.35]), [1, 0.82, 0.55], 6);
    return join(plate, arm, shade, bulb);
};
