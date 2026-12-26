// Rex, measured off the concept picture: a round bald head, black glasses, a
// full beard that comes to a point, and a gold crown that floats over it,
// tipped back and to one side. The measures are the ones of head.mjs.
import { LINE } from "./beard.mjs";
import { PANES } from "./glasses.mjs";
import { curve, mix, smooth } from "./maths.mjs";

const look = {
    id: "rex",
    name: "Rex",
    dyes: {
        skin: "9c4019",
        leaf: "2b2625",
        frame: "1d1c1e",
        glass: "1b1a1c",
        metal: "d88f27",
        button: "ffd46e",
        leaf2: "a34e05",
        shirt: "35234f",
        pants: "35234f",
        trim: "dba02d",
        mark: "dba02d",
    },
    /** Bare shins and bare arms. */
    cuff: false,
    /** The trousers are longer than the others', and the number is small. */
    hem: 0.46,
    number: { text: "23", high: 0.041, low: 0.058, wide: 0.42 },
    /** The eyes are this far below the top of the head. */
    eyes: 0.2325,
};

export const rex = {
    look,
    glasses: PANES,
    beard: {
        outline: [
            [0.219, 0.227],
            [0.226, 0.25],
            [0.226, 0.3293],
            [0.2223, 0.3593],
            [0.2156, 0.3817],
            [0.2043, 0.4012],
            [0.1871, 0.4192],
            [0.1677, 0.4371],
            [0.1452, 0.4551],
            [0.1198, 0.4731],
            [0.0943, 0.491],
            [0.069, 0.509],
            [0.046, 0.5269],
            [0.025, 0.5464],
            [0, 0.57],
        ],
        edge: LINE,
        /** How far ahead it comes, and how far behind. */
        front: curve([
            [0.2, -0.224],
            [0.3, -0.2125],
            [0.3256, -0.2085],
            [0.35, -0.212],
            [0.38, -0.216],
            [0.41, -0.2165],
            [0.44, -0.2135],
            [0.48, -0.205],
            [0.52, -0.192],
            [0.55, -0.179],
            [0.566, -0.17],
        ]),
        back: curve([
            [0.2, 0.21],
            [0.3, 0.18],
            [0.36, 0.09],
            [0.4, 0.03],
            [0.44, -0.02],
            [0.48, -0.066],
            [0.52, -0.112],
            [0.566, -0.15],
        ]),
        full: 2,
        /** Behind the ear, and along the jaw, it goes no further back. */
        rear: curve([
            [0.2, 0.026],
            [0.26, 0.026],
            [0.34, 0.038],
            [0.42, 0.03],
            [0.6, 0.0],
        ]),
        /** A clean line on the face, faded by the ears. */
        soft: ([x, , z]) =>
            mix(0.0011, 0.012, smooth(0.196, 0.219, x) * smooth(-0.09, 0, z)),
        reach: 2.1,
        fur: { count: 3600, long: 9, thick: 0.62, curl: 3.4, strong: 1 },
    },
    crown: {
        at: [-0.0105, -0.022, 0.05],
        lean: [0.135, 0.29],
        radius: 0.152,
        points: 7,
        turn: -0.25,
    },
};
