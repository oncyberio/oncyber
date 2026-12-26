// Bramble, measured off the concept picture: a round head and black glasses, a
// very large round beard that hangs over the chest, and a mohawk of curls that
// fades into the skin at the temples. The measures are the ones of head.mjs.
import { LINE } from "./beard.mjs";
import { PANES } from "./glasses.mjs";
import { curve, mix, smooth } from "./maths.mjs";

const look = {
    id: "bramble",
    name: "Bramble",
    dyes: {
        skin: "9a4419",
        leaf: "262120",
        frame: "1d1c1e",
        glass: "1b1a1c",
        shirt: "b3121f",
        pants: "b3121f",
        trim: "f1ece8",
        mark: "f1ece8",
    },
    /** Bare shins and bare arms. */
    cuff: false,
    hem: 0.475,
    number: { text: "13", high: 0.043, low: 0.05, wide: 0.42 },
    /** The eyes are this far below the top of the head. */
    eyes: 0.2325,
};

/** Where the hair begins over the forehead: further back to the sides. */
const hairline = (x) => -0.0757 + 5.9 * Math.min(x, 0.15) ** 2;

export const bramble = {
    look,
    glasses: PANES,
    beard: {
        outline: [
            [0.219, 0.227],
            [0.2386, 0.2719],
            [0.2548, 0.3066],
            [0.265, 0.3367],
            [0.2685, 0.3665],
            [0.2652, 0.3934, 0.6],
            [0.2708, 0.4177],
            [0.2698, 0.4478],
            [0.2621, 0.4779],
            [0.2524, 0.5, 1],
            [0.2524, 0.5266],
            [0.2466, 0.552],
            [0.2328, 0.5822],
            [0.2084, 0.61],
            [0.1772, 0.6308, 1],
            [0.1645, 0.6493],
            [0.1367, 0.6701],
            [0.1043, 0.6852],
            [0.0695, 0.6916, 0.7],
            [0.0371, 0.7003],
            [0, 0.7025],
        ],
        edge: LINE,
        /** Behind the ear, and along the jaw, it goes no further back. */
        rear: curve([
            [0.2, 0.03],
            [0.26, 0.034],
            [0.34, 0.058],
            [0.44, 0.056],
            [0.52, 0.03],
            [0.72, 0.0],
        ]),
        front: curve([
            [0.2, -0.224],
            [0.3, -0.2125],
            [0.3256, -0.2085],
            [0.35, -0.224],
            [0.38, -0.24],
            [0.42, -0.255],
            [0.47, -0.263],
            [0.52, -0.263],
            [0.57, -0.254],
            [0.62, -0.242],
            [0.66, -0.226],
            [0.685, -0.203],
            [0.704, -0.165],
        ]),
        back: curve([
            [0.2, 0.21],
            [0.3, 0.17],
            [0.36, 0.13],
            [0.42, 0.08],
            [0.48, 0.03],
            [0.54, -0.012],
            [0.6, -0.045],
            [0.65, -0.072],
            [0.685, -0.1],
            [0.704, -0.14],
        ]),
        full: 2.2,
        reach: 2.7,
        /** A clean line on the face, faded by the ears. */
        soft: ([x, , z]) =>
            mix(0.0011, 0.012, smooth(0.196, 0.219, x) * smooth(-0.09, 0, z)),
        fur: { count: 9000, long: 5, thick: 0.5, curl: 1.6, strong: 0.5 },
    },
    hair: {
        outline: [
            [0.1918, 0.168],
            [0.188, 0.15],
            [0.189, 0.1245],
            [0.194, 0.1011],
            [0.1847, 0.0768],
            [0.172, 0.0535],
            [0.159, 0.0331],
            [0.1515, 0.0232, 1],
            [0.147, 0.0117],
            [0.14, 0.001],
            [0.1315, -0.0075, 1],
            [0.1245, -0.024],
            [0.1157, -0.0327],
            [0.107, -0.0355, 1],
            [0.1005, -0.0495],
            [0.09, -0.056],
            [0.0815, -0.058, 1],
            [0.0715, -0.0765],
            [0.0585, -0.09],
            [0.043, -0.0935],
            [0.0319, -0.0905, 1],
            [0.024, -0.102],
            [0.0144, -0.1118],
            [0, -0.1168],
        ],
        line: hairline,
        temple: [0.087, 0.168],
        nape: 0.285,
        /** Where hair is painted on the skin: it fades out at the temples. */
        on: ([x, t, z]) => {
            const fade = mix(0.002, 0.045, smooth(0.11, 0.19, x));
            const low = mix(0.2, 0.385, smooth(0, 0.19, z));
            return (
                smooth(-fade, 0.002, z - hairline(x)) *
                smooth(low, low - 0.09, t)
            );
        },
        /** How much its curls stand out behind, and how dark it is between. */
        curl: 0.007,
        deep: 0.3,
        fur: { count: 9000, long: 5, thick: 0.5, curl: 1.6, strong: 0.5 },
    },
};
