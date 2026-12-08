/** @jest-environment node */
import { MANNEQUIN, MANNEQUIN_BONES, mannequinBase } from "./base";
import { createMannequin, createMannequinCrowd } from "./create";
import { AURA_STOPS, LOOK, LOOK_SIZE, auraAt, lookRow } from "./look";
import {
    MANNEQUIN_LEVELS,
    ROOM_LEVEL,
    mannequinMesh,
    type MannequinMesh,
} from "./mesh";
import { AURA_DRIFT, AURA_HUE_SPREAD, AURA_STYLE, variedStyle } from "./styles";
import * as THREE from "three/webgpu";

const base = mannequinBase();
let mesh: MannequinMesh;
beforeAll(async () => {
    mesh = await mannequinMesh(base);
});

const boneIndex = (name: string) =>
    MANNEQUIN_BONES.findIndex(([bone]) => bone === name);

describe("the mannequin's base", () => {
    it("puts every place it names on its surface", () => {
        for (const [name, at] of Object.entries(base.places))
            expect([name, Math.abs(base.surface.eval(...at)) < 0.001]).toEqual([
                name,
                true,
            ]);
    });

    it("is the same on both sides", () => {
        for (const [name] of MANNEQUIN_BONES) {
            if (!name.startsWith("left")) continue;
            const left = base.joints[name];
            const right =
                base.joints[name.replace("left", "right") as typeof name];
            expect(right[0]).toBeCloseTo(-left[0], 9);
            expect(right[1]).toBeCloseTo(left[1], 9);
            expect(right[2]).toBeCloseTo(left[2], 9);
        }
    });

    it("stands as tall as it is asked to, its head its own length", () => {
        expect(base.places.crown[1]).toBeCloseTo(1.7, 3);
        expect(base.head.length).toBe(MANNEQUIN.head.length);
        // A chin that comes to a point: much narrower than the skull.
        const half = (y: number) => {
            let x = 0;
            while (base.surface.eval(x, y, 0.01) < 0) x += 0.0005;
            return x;
        };
        const chinY = 1.7 - MANNEQUIN.head.length;
        expect(half(chinY + 0.02)).toBeLessThan(half(chinY + 0.14) * 0.6);
    });

    it("has a jaw: the face stays forward down to its flat underside", () => {
        // How far forward the middle line comes at a height.
        const front = (y: number) => {
            let z = 0.2;
            while (z > -0.1 && base.surface.eval(0, y, z) > 0) z -= 0.0005;
            return z;
        };
        const chinY = 1.7 - MANNEQUIN.head.length;
        const eyes = base.places.eyes[1];
        // Above the chin the face is still most of the way forward ...
        expect(front(chinY + 0.012)).toBeGreaterThan(front(eyes) * 0.7);
        // ... and just below it the front steps back to the neck's.
        expect(front(chinY + 0.012) - front(chinY - 0.012)).toBeGreaterThan(
            0.03
        );
    });

    it("has a man's build: as wide at the chest as at the hips", () => {
        // How far out the trunk reaches from the middle at a height.
        const half = (y: number) => {
            let x = 0;
            while (x < 0.4 && base.surface.eval(x, y, 0) <= 0) x += 0.0005;
            return x;
        };
        // At 1.7 m: the chest under the arms, the waist, the hips.
        const [chest, waist, hips] = [half(1.24), half(1), half(0.86)];
        expect(chest).toBeGreaterThan(hips);
        expect(waist).toBeLessThan(chest * 0.8);
    });
});

describe("the mannequin's mesh", () => {
    it("keeps each level within its triangles, finest first", () => {
        const counts = mesh.levels.map((list) => list.length / 3);
        counts.forEach((count, i) =>
            expect(count).toBeLessThanOrEqual(MANNEQUIN_LEVELS[i])
        );
        expect(counts[ROOM_LEVEL]).toBeLessThanOrEqual(2000);
        for (let i = 1; i < counts.length; i++)
            expect(counts[i - 1]).toBeGreaterThan(counts[i]);
    });

    it("shares one set of vertices between its levels", () => {
        const count = mesh.positions.length / 3;
        for (const list of mesh.levels)
            for (const index of list) expect(index).toBeLessThan(count);
    });

    it("gives every vertex bones whose shares add up to one", () => {
        for (let v = 0; v < mesh.positions.length / 3; v++) {
            const shares = mesh.skinWeight.subarray(v * 4, v * 4 + 4);
            expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
        }
    });

    it("has the head carried by the head and a hand by its hand", () => {
        const mostly = (near: readonly number[]) => {
            let best = -1;
            let distance = Infinity;
            for (let v = 0; v < mesh.positions.length / 3; v++) {
                const d = Math.hypot(
                    mesh.positions[v * 3] - near[0],
                    mesh.positions[v * 3 + 1] - near[1],
                    mesh.positions[v * 3 + 2] - near[2]
                );
                if (d < distance) [best, distance] = [v, d];
            }
            return mesh.skinIndex[best * 4];
        };
        expect(mostly(base.places.crown)).toBe(boneIndex("head"));
        const wrist = base.joints.leftHand;
        const hand = [wrist[0] + 0.05, wrist[1] - 0.06, wrist[2]];
        expect(mostly(hand)).toBe(boneIndex("leftHand"));
    });
});

describe("a look on the mannequin", () => {
    const row = lookRow(AURA_STYLE, base);

    it("fills a row of the table", () => {
        expect(row.length).toBe(LOOK_SIZE);
        expect(row[LOOK.misc * 4 + 3]).toBe(AURA_STYLE.aura.stops.length);
        expect(AURA_STYLE.aura.stops.length).toBeLessThanOrEqual(AURA_STOPS);
    });

    it("is lavender on the crown, warm under the chin, cool on the shoulders", () => {
        const hue = (point: readonly number[]) => {
            const [r, g, b] = auraAt(row, point);
            const colour = new THREE.Color(r, g, b);
            const hsl = { h: 0, s: 0, l: 0 };
            colour.getHSL(hsl);
            return hsl.h * 360;
        };
        // Violet to blue up top, orange to yellow at the chin.
        expect(hue(base.places.crown)).toBeGreaterThan(240);
        expect(hue(base.places.crown)).toBeLessThan(290);
        expect(hue(base.places.chin)).toBeGreaterThan(20);
        expect(hue(base.places.chin)).toBeLessThan(60);
        expect(hue(base.places.shoulder)).toBeGreaterThan(220);
        expect(hue(base.places.shoulder)).toBeLessThan(260);
    });

    it("blurs smoothly: no step between two points a millimetre apart", () => {
        let worst = 0;
        let last = auraAt(row, [0, 1.1, 0.08]);
        for (let y = 1.101; y <= 1.72; y += 0.001) {
            const now = auraAt(row, [0, y, 0.08]);
            worst = Math.max(
                worst,
                ...now.map((c, k) => Math.abs(c - last[k]))
            );
            last = now;
        }
        expect(worst).toBeLessThan(0.02);
    });

    it("is never black far from every stop", () => {
        const foot = auraAt(row, [0.1, 0.05, 0.05]);
        expect(Math.max(...foot)).toBeGreaterThan(0.3);
    });
});

describe("visitors of a character", () => {
    it("are the character as drawn at 0, and the same for the same seed", () => {
        expect(variedStyle(AURA_STYLE, 0)).toBe(AURA_STYLE);
        expect(variedStyle(AURA_STYLE, 7)).toEqual(variedStyle(AURA_STYLE, 7));
    });

    it("differ from one another a little, in colour and in place", () => {
        const hueOf = (hex: string) => {
            const hsl = { h: 0, s: 0, l: 0 };
            new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace);
            return hsl.h;
        };
        const seen = new Set<string>();
        for (let seed = 1; seed <= 40; seed++) {
            const varied = variedStyle(AURA_STYLE, seed);
            seen.add(varied.aura.stops[0].colour);
            varied.aura.stops.forEach((stop, i) => {
                const own = AURA_STYLE.aura.stops[i];
                let turned = Math.abs(hueOf(stop.colour) - hueOf(own.colour));
                turned = Math.min(turned, 1 - turned);
                expect(turned).toBeLessThanOrEqual(
                    AURA_HUE_SPREAD * 1.2 + 0.01
                );
                const slid = stop.offset[1] - (own.offset?.[1] ?? 0);
                expect(Math.abs(slid)).toBeLessThanOrEqual(AURA_DRIFT + 1e-9);
            });
        }
        expect(seen.size).toBeGreaterThan(30);
    });
});

describe("drawing mannequins", () => {
    it("is one mesh and one material for a figure, posable by its bones", async () => {
        const made = await createMannequin(AURA_STYLE, { base, mesh });
        expect(made.mesh.isSkinnedMesh).toBe(true);
        expect(made.mesh.skeleton.bones).toHaveLength(MANNEQUIN_BONES.length);
        expect(made.triangles()).toBe(mesh.levels[0].length / 3);
        made.setLevel(2);
        expect(made.triangles()).toBe(mesh.levels[2].length / 3);
        expect(made.bones.leftHand.parent).toBe(made.bones.leftLowerArm);
        made.dispose();
    });

    it("draws a crowd as one instanced mesh, a look a figure", () => {
        const styles = [0, 1, 2].map((seed) => variedStyle(AURA_STYLE, seed));
        const { crowd, looks, dispose } = createMannequinCrowd(
            base,
            mesh,
            styles,
            1
        );
        expect(crowd.count).toBe(3);
        expect(looks.capacity).toBe(3);
        expect(crowd.geometry.index.count).toBe(mesh.levels[1].length);
        dispose();
    });
});
