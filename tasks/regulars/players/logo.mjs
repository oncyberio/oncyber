// The Oncyber logo, read from the brand's own file, so what the players wear
// is always the real one: frontend/public/brand/oncyber-original.svg.
import fs from "node:fs";
import { toLine } from "./maths.mjs";

const FILE = new URL(
    "../../../frontend/public/brand/oncyber-original.svg",
    import.meta.url
);

/** Its outlines, with the middle at 0 and the sides at -1 and 1, y down. */
const OUTLINES = (() => {
    const svg = fs.readFileSync(FILE, "utf8");
    const [, , width, height] = svg
        .match(/viewBox="([^"]+)"/)[1]
        .split(/[\s,]+/)
        .map(Number);
    const words = svg.match(/\sd="([^"]+)"/)[1].match(/[A-Za-z]|-?[\d.]+/g);
    const outlines = [];
    let line = null;
    let here = [0, 0];
    let order = "";
    const number = () => Number(words.shift());
    while (words.length) {
        if (/[A-Za-z]/.test(words[0])) order = words.shift();
        if (order === "M")
            outlines.push((line = [(here = [number(), number()])]));
        else if (order === "L") line.push((here = [number(), number()]));
        else if (order === "H") line.push((here = [number(), here[1]]));
        else if (order === "V") line.push((here = [here[0], number()]));
        else if (order === "Z") line.push(line[0]);
        else if (order === "C") {
            const [a, b, c, d] = [
                here,
                ...[0, 1, 2].map(() => [number(), number()]),
            ];
            for (let i = 1; i <= 24; i++) {
                const t = i / 24;
                const s = 1 - t;
                line.push(
                    [0, 1].map(
                        (k) =>
                            s * s * s * a[k] +
                            3 * s * s * t * b[k] +
                            3 * s * t * t * c[k] +
                            t * t * t * d[k]
                    )
                );
            }
            here = d;
        } else throw new Error(`The logo has a "${order}" in its path`);
    }
    return outlines.map((list) =>
        list.map(([x, y]) => [
            (x - width / 2) / (width / 2),
            (y - height / 2) / (width / 2),
        ])
    );
})();

/** How far a place is from the edge of the logo, less than nothing in it. */
export function logo(x, y) {
    let inside = false;
    let near = Infinity;
    for (const list of OUTLINES) {
        near = Math.min(near, toLine([x, y], list)[0]);
        for (let i = 1; i < list.length; i++) {
            const [a, b] = [list[i - 1], list[i]];
            if (
                a[1] > y !== b[1] > y &&
                x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
            )
                inside = !inside;
        }
    }
    return inside ? -near : near;
}
