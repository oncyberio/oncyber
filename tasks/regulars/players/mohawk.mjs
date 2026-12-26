// A mohawk of curls: high in the middle, short at the sides, and painted on
// the skull where it fades out.
import { cover, furOf, pairs } from "./fur.mjs";
import { AHEAD, SKULL, lying, onSkull, over, skull, texel } from "./head.mjs";
import { clamp, curve, lerp, mix, smooth } from "./maths.mjs";

const HALF = Math.PI / 2;

/**
 * `outline` is what is seen of it from ahead, as [x, t] places from the
 * temple up to the middle, with a fold between two curls at the ones that say
 * so; `line` is how far behind it begins over the forehead by x, `temple` and
 * `nape` how far down it goes at the side and behind.
 */
export function mohawkOf({ outline, line, temple, nape, ...look }) {
    // Its outline is on a ridge that runs over the head from ear to ear,
    // further back to the sides, always behind the line where it begins.
    const ridge = outline.map(([x, t, fold]) => {
        const p = [x, t, Math.max(AHEAD, line(x) + 0.03)];
        const [side, ahead] = lying(p);
        return { p, side, ahead, high: skull(p), fold };
    });
    /** The ridge without its curls. */
    const smoothly = (what) => (side) => {
        let [sum, all] = [0, 0];
        for (const q of ridge) {
            const k = Math.exp(-(((side - q.side) / 0.09) ** 2)) + 1e-9;
            sum += k * q[what];
            all += k;
        }
        return sum / all;
    };
    const table = (f) =>
        curve(
            Array.from({ length: 41 }, (_, i) => [
                (i / 40) * 1.4,
                f((i / 40) * 1.4),
            ])
        );
    const ridgeHigh = table(smoothly("high"));
    const ridgeAhead = table(smoothly("ahead"));
    /** Where it begins, seen from the heart of the skull. */
    const begins = table((side) => {
        const x = SKULL * Math.sin(side);
        const z = (AHEAD - line(x)) / (SKULL * Math.cos(side) + 1e-6);
        return Math.asin(clamp(z, -1, 1));
    });
    /** Where it ends: places on the skull from the temple (0) to the nape. */
    const ends = (k) => {
        const t = mix(temple[1], nape, smooth(0, 1, k));
        const r = Math.sqrt(SKULL ** 2 - (t - SKULL) ** 2);
        const from = Math.asin((temple[0] - AHEAD) / r);
        const angle = mix(from, HALF, k);
        return [r * Math.cos(angle), t, AHEAD + r * Math.sin(angle)];
    };
    const endsAhead = (() => {
        const list = Array.from({ length: 25 }, (_, i) => lying(ends(i / 24)));
        return curve(list.reverse());
    })();
    const fall = curve([
        [0, 1],
        [0.12, 0.985],
        [0.3, 0.87],
        [0.55, 0.6],
        [0.8, 0.27],
        [1, 0],
    ]);
    /** From the ridge (0) to where it begins (1) or, behind, ends (-1). */
    const across = ([side, ahead]) => {
        const top = ridgeAhead(side);
        return ahead > top
            ? (ahead - top) / Math.max(begins(side) - top, 0.02)
            : (ahead - top) / Math.max(top - endsAhead(side), 0.02);
    };
    const high = (way) => {
        const k = clamp(across(way), -1, 1);
        return ridgeHigh(way[0]) * (k > 0 ? Math.sqrt(1 - k ** 2) : fall(-k));
    };
    const shape = (p) => skull(p) - high(lying(p));

    // Curls: the ones of the outline, then rows of them behind it.
    const curls = [];
    const folds = ridge.map((q, i) => (q.fold ? i : -1)).filter((i) => i >= 0);
    const last = ridge.length - 1;
    [...folds, last].forEach((i, k) => {
        if (!k) return;
        const [a, b] = [ridge[folds[k - 1]].side, ridge[i].side];
        // The one in the middle is whole, but only half of it is here.
        const middle = i === last ? 0 : (a + b) / 2;
        curls.push({
            side: middle,
            ahead: ridgeAhead(middle),
            wide: a - middle,
            top: true,
        });
    });
    const place = (way, more) => {
        const much = high(way);
        return over(...way, much + more * look.curl * smooth(0, 0.06, much));
    };
    // Along the middle it is a chain of curls, from the ridge to the nape.
    const CHAIN = 8;
    const middle = (k) => [0, mix(ridgeAhead(0), endsAhead(0), k)];
    const chain = [ridge[last].p];
    for (let k = 1; k <= CHAIN; k++) {
        const on = (phase) => middle((phase - 0.5) / (CHAIN - 0.5));
        chain.push(place(on(k - 0.24), 0));
        if (k === CHAIN) break;
        chain.push(
            place(on(k), -1.5),
            place(on(k + 0.24), 0),
            place(on(k + 0.5), 0.8)
        );
        curls.push({ side: 0, ahead: on(k + 0.5)[1], wide: 0.15 });
    }
    const end = onSkull(ends(1), 0.003);
    chain.push(end);
    // Its sides behind the ridge: rows from where it ends up to that chain.
    const STEP = 0.07;
    const ROWS = 8;
    const behind = Array.from({ length: ROWS - 1 }, (_, i) => {
        const k = (i + 1) / ROWS;
        const a = onSkull(ends(k));
        const b = over(0.13, middle(k)[1]);
        const far = Math.hypot(...a.map((v, j) => v - b[j]));
        const count = lying(a)[0] < 0.3 ? 0 : Math.round((far * 1.3) / STEP);
        return Array.from({ length: count + 1 }, (_, j) => {
            if (!j) return onSkull(a, 0.003);
            const way = lying(lerp(a, b, j / count));
            const up = (count - j + i) % 2;
            if (up) curls.push({ side: way[0], ahead: way[1], wide: 0.17 });
            return place(way, j === count ? -0.7 : up ? 0.6 : -0.6);
        });
    });
    /** The line where it begins, from the temple to the middle. */
    const beginsAt = (u) => {
        const x = Math.sin(((1 - u) * Math.PI) / 2) * 0.2;
        const z = line(x);
        return onSkull([
            x,
            SKULL - Math.sqrt(SKULL ** 2 - x ** 2 - (z - AHEAD) ** 2),
            z,
        ]);
    };
    /** A row of `count` places before the ridge, `far` of the way up to it. */
    const front = (count, far) =>
        Array.from({ length: count }, (_, i) => {
            const u = i / (count - 1);
            const from = lying(beginsAt(u));
            if (!far) return onSkull(beginsAt(u), 0.003);
            if (!i) return onSkull(lerp(beginsAt(0), ends(0), far), 0.003);
            const side = from[0];
            const way = [side, mix(begins(side), ridgeAhead(side), far)];
            return over(...way, high(way));
        });
    const rows = () => [
        front(10, 0),
        front(9, 0.22),
        front(9, 0.6),
        ridge.map(({ p }, i) => (i ? p : onSkull(p, 0.003))),
        ...behind,
        [end],
    ];

    /** How far up on a curl a place is, from 0 between them to 1. */
    const lump = (p) => {
        const [side, ahead] = lying(p);
        let most = 0;
        for (const c of curls) {
            const far = (ahead - c.ahead) * Math.cos(side);
            const d = Math.hypot(
                (side - c.side) / c.wide,
                far / (c.top ? (far > 0 ? 0.6 : 0.14) : c.wide)
            );
            if (d < 1) most = Math.max(most, 1 - d * d);
        }
        return most;
    };
    const wideAhead = curve([
        [-2, 1],
        [0, 0.34],
        [0.36, 0],
    ]);
    const at = (p) => {
        const [side, ahead] = lying(p);
        return texel("hair", wideAhead(ahead), side / 1.3);
    };
    const fur = furOf("hair", look.fur);
    return {
        on: look.on,
        /** How far behind its line a place on the skull is. */
        inside: ([x, t, z]) =>
            z - line(Math.abs(x)) - 2 * Math.max(0, t - temple[1]),
        high: (p) => high(lying(p)),
        build: (mesh, place) =>
            cover(
                mesh,
                place,
                shape,
                [
                    ...pairs(rows()),
                    [[...behind.map((row) => row[row.length - 1]), end], chain],
                ],
                at,
                "hair"
            ),
        painter: ({ p, dye, ...how }) => {
            const deep = smooth(0, 0.05, high(lying(p)));
            return dye(
                "leaf",
                fur(how) * (1 - look.deep * deep * (1 - lump(p)))
            );
        },
    };
}
