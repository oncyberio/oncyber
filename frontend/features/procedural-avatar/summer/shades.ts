import type { SummerKitData } from "./kit";

/**
 * Shades and marks made for a Summer-style avatar, in the flat, cut-out
 * way Summer's own are: a shape a little in front of the head, an arm back
 * to each side of it. In the model's own space (it faces -z), as plain
 * triangles, each with where on the map its colour is.
 */
export interface MadePiece {
    /** x, y, z for each corner of each triangle. */
    position: number[];
    /** u, v for each corner. */
    uv: number[];
}

type Point = [number, number];

/** How thick shades are, front to back. */
const DEPTH = 0.012;
/** How far in front of the shades their marks are. */
const PROUD = 0.003;

function circle(x: number, y: number, r: number, sides = 20): Point[] {
    return Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return [x + Math.cos(a) * r, y + Math.sin(a) * r] as Point;
    });
}

function rectangle(x: number, y: number, w: number, h: number): Point[] {
    return [
        [x - w / 2, y - h / 2],
        [x + w / 2, y - h / 2],
        [x + w / 2, y + h / 2],
        [x - w / 2, y + h / 2],
    ];
}

/** A rectangle with its corners rounded off, `r` across. */
function rounded(x: number, y: number, w: number, h: number, r: number) {
    const corners: [number, number, number][] = [
        [x + w / 2 - r, y + h / 2 - r, 0],
        [x - w / 2 + r, y + h / 2 - r, 1],
        [x - w / 2 + r, y - h / 2 + r, 2],
        [x + w / 2 - r, y - h / 2 + r, 3],
    ];
    return corners.flatMap(([cx, cy, quarter]) =>
        Array.from({ length: 5 }, (_, i) => {
            const a = ((quarter + i / 4) * Math.PI) / 2;
            return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Point;
        })
    );
}

function heart(x: number, y: number, r: number, sides = 28): Point[] {
    // The usual heart curve, 32 across, set `r` across and its middle on
    // the lens.
    return Array.from({ length: sides }, (_, i) => {
        const t = (i / sides) * Math.PI * 2;
        const hx = 16 * Math.sin(t) ** 3;
        const hy =
            13 * Math.cos(t) -
            5 * Math.cos(2 * t) -
            2 * Math.cos(3 * t) -
            Math.cos(4 * t);
        return [x + (hx / 32) * r * 2, y + ((hy + 2) / 32) * r * 2] as Point;
    });
}

/** A cross of two bars, `r` from its middle to each end. */
function cross(x: number, y: number, r: number, width: number): Point[][] {
    return [1, -1].map((turn) => {
        const along: Point = [Math.SQRT1_2 * r, turn * Math.SQRT1_2 * r];
        const across: Point = [
            (-turn * Math.SQRT1_2 * width) / 2,
            (Math.SQRT1_2 * width) / 2,
        ];
        return [
            [x - along[0] - across[0], y - along[1] - across[1]],
            [x + along[0] - across[0], y + along[1] - across[1]],
            [x + along[0] + across[0], y + along[1] + across[1]],
            [x - along[0] + across[0], y - along[1] + across[1]],
        ];
    });
}

class Builder {
    position: number[] = [];
    uv: number[] = [];
    constructor(private colour: [number, number]) {}
    triangle(a: number[], b: number[], c: number[]) {
        this.position.push(...a, ...b, ...c);
        for (let i = 0; i < 3; i++) this.uv.push(...this.colour);
    }
    /**
     * A flat shape seen from the front at `z` and from behind a little
     * further back: a fan from its middle, so any shape its middle can see
     * all of.
     */
    shape(outline: Point[], z: (x: number) => number, depth = DEPTH) {
        const mid = outline.reduce(
            (sum, [x, y]) => [
                sum[0] + x / outline.length,
                sum[1] + y / outline.length,
            ],
            [0, 0]
        );
        outline.forEach(([x, y], i) => {
            const [nx, ny] = outline[(i + 1) % outline.length];
            const front = [
                [mid[0], mid[1], z(mid[0])],
                [x, y, z(x)],
                [nx, ny, z(nx)],
            ];
            const back = front.map(([px, py, pz]) => [px, py, pz + depth]);
            // Seen from the front (-z) and from behind alike.
            this.triangle(front[0], front[2], front[1]);
            this.triangle(back[0], back[1], back[2]);
        });
    }
    /** A strip from one point to another, `width` high, seen from both sides. */
    bar(from: number[], to: number[], width: number) {
        const a = [from[0], from[1] - width / 2, from[2]];
        const b = [to[0], to[1] - width / 2, to[2]];
        const c = [to[0], to[1] + width / 2, to[2]];
        const d = [from[0], from[1] + width / 2, from[2]];
        this.triangle(a, b, c);
        this.triangle(a, c, d);
        this.triangle(a, c, b);
        this.triangle(a, d, c);
    }
}

/**
 * Shades of one of the shapes made here (1 to 4 of
 * `SUMMER_SHAPES.shades`), with their marks (0 to 2 of `marks`), or only
 * marks for Summer's own shades (0), whose own crosses are painted.
 */
export function makeShades(
    data: SummerKitData,
    shape: number,
    marks: number
): { lens: MadePiece; marks: MadePiece } {
    const { front, lenses } = data.shades;
    const { centre, radius } = data.head;
    const lens = new Builder(data.swatches.lens);
    const mark = new Builder(data.swatches.mark);
    const y = (lenses[0][1] + lenses[1][1]) / 2;
    const apart = (lenses[1][0] - lenses[0][0]) / 2;
    const middle = (lenses[0][0] + lenses[1][0]) / 2;
    const flat = () => front;
    /** Where each lens's marks go, and how far out the lens reaches. */
    let reach = apart;
    let top = y;
    if (shape === 1) {
        // Round: a circle on each eye, a bridge between.
        const r = 0.105;
        for (const side of [-1, 1])
            lens.shape(circle(middle + side * apart, y, r), flat);
        lens.shape(
            rectangle(middle, y + 0.035, 2 * (apart - r) + 0.02, 0.024),
            flat
        );
        reach = apart + r;
        top = y + 0.035;
    } else if (shape === 2) {
        // Visor: one band across, curved round the head, its ends rounded.
        const w = 0.66;
        const h = 0.13;
        const r = 0.045;
        const around = radius + 0.035;
        const z = (x: number) =>
            centre[2] -
            Math.sqrt(Math.max(0, around * around - (x - centre[0]) ** 2));
        const half = (x: number) => {
            const past = Math.abs(x - middle) - (w / 2 - r);
            return past <= 0
                ? h / 2
                : h / 2 - r + Math.sqrt(Math.max(0, r * r - past * past));
        };
        const strips = 16;
        for (let i = 0; i < strips; i++) {
            const x0 = middle - w / 2 + (w * i) / strips;
            const x1 = x0 + w / strips;
            lens.shape(
                [
                    [x0, y - half(x0)],
                    [x1, y - half(x1)],
                    [x1, y + half(x1)],
                    [x0, y + half(x0)],
                ],
                z
            );
        }
        reach = w / 2;
        top = y + 0.03;
    } else if (shape === 3) {
        // Slim: a narrow bar on each eye, a bridge between.
        const w = 0.22;
        for (const side of [-1, 1])
            lens.shape(rounded(middle + side * apart, y, w, 0.075, 0.02), flat);
        lens.shape(
            rectangle(middle, y + 0.015, 2 * apart - w + 0.02, 0.022),
            flat
        );
        reach = apart + w / 2;
        top = y + 0.015;
    } else if (shape === 4) {
        // Hearts.
        const r = 0.12;
        for (const side of [-1, 1])
            lens.shape(heart(middle + side * apart, y, r), flat);
        lens.shape(rectangle(middle, y + 0.04, 2 * apart - r, 0.024), flat);
        reach = apart + r * 0.9;
        top = y + 0.04;
    }
    if (shape >= 1 && shape <= 4) {
        // An arm back from each side to past the middle of the head.
        for (const side of [-1, 1]) {
            const x = middle + side * reach;
            const z =
                shape === 2
                    ? centre[2] -
                      Math.sqrt(
                          Math.max(
                              0,
                              (radius + 0.035) ** 2 - (x - centre[0]) ** 2
                          )
                      )
                    : front + DEPTH / 2;
            lens.bar(
                [x, top, z],
                [x + side * 0.01, top, centre[2] + 0.06],
                0.024
            );
        }
    }
    // Marks, a little in front of the lenses (shades of shape 0 paint
    // their own crosses: marks here only for their dots).
    const markZ = (x: number) =>
        shape === 2
            ? centre[2] -
              Math.sqrt(
                  Math.max(0, (radius + 0.035) ** 2 - (x - centre[0]) ** 2)
              ) -
              PROUD
            : front - PROUD;
    if (shape <= 4)
        for (const side of [-1, 1]) {
            const x = middle + side * apart;
            const my = y + (shape === 4 ? 0.005 : 0);
            if (marks === 0 && shape !== 0)
                for (const bar of cross(x, my, 0.045, 0.02))
                    mark.shape(bar, markZ, 0);
            if (marks === 1) mark.shape(circle(x, my, 0.026, 12), markZ, 0);
        }
    return {
        lens: { position: lens.position, uv: lens.uv },
        marks: { position: mark.position, uv: mark.uv },
    };
}
