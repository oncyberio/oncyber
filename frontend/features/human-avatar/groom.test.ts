import { LIGHT_SIDES, growGroom, lightGroom } from "./groom";
import type { Groom } from "./groom";
import { HAIR_STYLES } from "./hair";
import type { PersonData } from "./person";

const CENTRE = [0, 160, 0];
const RADIUS = 9;

/** A scalp: the top half of a ball, hair growing all over it. */
function dome() {
    const rings = 6;
    const round = 12;
    const p: number[] = [];
    const n: number[] = [];
    for (let r = 0; r <= rings; r++) {
        const tilt = (r / rings) * (Math.PI / 2);
        for (let s = 0; s < round; s++) {
            const turn = (s / round) * Math.PI * 2;
            const out = [
                Math.sin(tilt) * Math.cos(turn),
                Math.cos(tilt),
                Math.sin(tilt) * Math.sin(turn),
            ];
            n.push(...out);
            p.push(...out.map((v, k) => CENTRE[k] + v * RADIUS));
        }
    }
    const index: number[] = [];
    for (let r = 0; r < rings; r++)
        for (let s = 0; s < round; s++) {
            const a = r * round + s;
            const b = r * round + ((s + 1) % round);
            index.push(a, b, a + round, b, b + round, a + round);
        }
    const count = p.length / 3;
    const hairs = new Float32Array(count * 4);
    for (let v = 0; v < count; v++) hairs[v * 4 + 3] = 1;
    const data = {
        meta: {
            nSrc: count,
            nRender: count,
            groups: [{ name: "M_Face", start: 0, count: index.length }],
        },
        nHead: count,
        src: Uint32Array.from({ length: count }, (_, i) => i),
        index: new Uint32Array(index),
    } as unknown as PersonData;
    return {
        data,
        p: new Float32Array(p),
        n: new Float32Array(n),
        hairs,
    };
}

const grow = (style: string, amount: number) => {
    const { data, p, n, hairs } = dome();
    return growGroom(
        data,
        p,
        n,
        hairs,
        HAIR_STYLES[style],
        1,
        { p, n },
        amount
    );
};

const fromCentre = (g: Groom, place: number) =>
    Math.hypot(
        g.position[place * 3] - CENTRE[0],
        g.position[place * 3 + 1] - CENTRE[1],
        g.position[place * 3 + 2] - CENTRE[2]
    );

describe("growGroom", () => {
    it("grows as many strands as asked, each from the scalp", () => {
        const all = grow("crop", 0.02);
        const half = grow("crop", 0.01);
        expect(all.count).toBe(half.count * 2);
        expect(all.position.length).toBe(all.count * all.points * 3);
        expect(all.light.length).toBe(
            all.count * all.points * LIGHT_SIDES.length
        );
        for (let s = 0; s < all.count; s++) {
            // The dome's flat triangles lie a little inside the ball.
            const root = fromCentre(all, s * all.points);
            expect(root).toBeGreaterThan(RADIUS * 0.9);
            expect(root).toBeLessThan(RADIUS * 1.01);
        }
    });

    it("lets long hair fall, and keeps it out of the head", () => {
        const g = grow("long", 0.01);
        let fell = 0;
        for (let s = 0; s < g.count; s++) {
            const root = s * g.points;
            const tip = root + g.points - 1;
            if (g.position[tip * 3 + 1] < g.position[root * 3 + 1] - 15) fell++;
            for (let k = 1; k < g.points; k++)
                if (g.position[(root + k) * 3 + 1] > CENTRE[1])
                    expect(fromCentre(g, root + k)).toBeGreaterThan(
                        RADIUS * 0.85
                    );
        }
        expect(fell / g.count).toBeGreaterThan(0.9);
    });

    it("grows hair only where the rule for the hairline lets it", () => {
        const { data, p, n, hairs } = dome();
        // Hair above a level line, none below it.
        const line = CENTRE[1] + 4;
        const g = growGroom(
            data,
            p,
            n,
            hairs,
            HAIR_STYLES.buzz,
            1,
            { p, n },
            0.01,
            (_x, y) => (y > line ? 1 : 0)
        );
        // The line wanders by under half a centimetre.
        for (let s = 0; s < g.count; s++)
            expect(g.position[s * g.points * 3 + 1]).toBeGreaterThan(
                line - 0.5
            );
    });

    it("gives every strand a shade from 0 to 1", () => {
        const g = grow("long", 0.02);
        for (const shade of g.shade) {
            expect(shade).toBeGreaterThanOrEqual(0);
            expect(shade).toBeLessThanOrEqual(1);
        }
    });
});

describe("lightGroom", () => {
    it("shades hair that lies under other hair", () => {
        // A thick sheet of level strands above one strand.
        const sheet = 2000;
        const points = 4;
        const count = sheet + 1;
        const position = new Float32Array(count * points * 3);
        for (let s = 0; s < count; s++)
            for (let k = 0; k < points; k++) {
                const o = (s * points + k) * 3;
                position[o] = k * 2;
                position[o + 1] = s < sheet ? 5 : 0;
                position[o + 2] = s < sheet ? (s / sheet) * 6 : 3;
            }
        const groom: Groom = {
            count,
            points,
            position,
            light: new Float32Array(count * points * LIGHT_SIDES.length),
            shade: new Float32Array(count),
            centre: [0, -100, 0],
        };
        lightGroom(groom, { centre: [0, -100, 0], radius: [1, 1, 1] }, 0.7);
        const up = LIGHT_SIDES.findIndex((s) => s.join() === "0,1,0");
        const sides = LIGHT_SIDES.length;
        const under = groom.light[(sheet * points + 1) * sides + up];
        const top = groom.light[(1 * points + 1) * sides + up];
        expect(top).toBeCloseTo(1);
        expect(under).toBeLessThan(0.5);
        // From the front, nothing is in the lone strand's way.
        const front = LIGHT_SIDES.findIndex((s) => s.join() === "0,0,1");
        expect(groom.light[(sheet * points + 1) * sides + front]).toBeCloseTo(
            1
        );
    });
});
