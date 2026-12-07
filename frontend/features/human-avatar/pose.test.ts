import { MOTIONS, legsUnderHips, mixPoses, posePerson } from "./pose";
import type { PersonData } from "./person";

/** An arm of two joints along x with a vertex at its end. */
function arm(): PersonData {
    return {
        meta: { nSrc: 2, nRender: 0, groups: [] },
        joints: [
            { name: "a", parent: -1, at: [0, 0, 0], humanoid: "leftUpperArm" },
            { name: "b", parent: 0, at: [10, 0, 0], humanoid: "leftLowerArm" },
        ],
        // The first vertex goes with the upper arm, the second with the lower.
        skinJoints: new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0]),
        skinWeights: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0]),
    } as unknown as PersonData;
}
const rest = new Float32Array([5, 0, 0, 20, 0, 0]);
const joints = new Float32Array([0, 0, 0, 10, 0, 0]);

describe("posePerson", () => {
    it("leaves the rest pose alone", () => {
        expect([...posePerson(arm(), rest, joints, {})]).toEqual([...rest]);
    });

    it("carries children with their parent", () => {
        const p = posePerson(arm(), rest, joints, {
            leftUpperArm: [0, 0, -90],
        });
        // A quarter turn about z brings the arm straight down.
        expect(p[0]).toBeCloseTo(0);
        expect(p[1]).toBeCloseTo(-5);
        expect(p[3]).toBeCloseTo(0);
        expect(p[4]).toBeCloseTo(-20);
    });

    it("bends at the child joint", () => {
        const p = posePerson(arm(), rest, joints, {
            leftLowerArm: [0, -90, 0],
        });
        expect(p[0]).toBeCloseTo(5);
        expect(p[3]).toBeCloseTo(10);
        expect(p[5]).toBeCloseTo(10);
    });
});

describe("motions", () => {
    it("start in the rest pose", () => {
        for (const motion of Object.values(MOTIONS))
            for (const turn of Object.values(motion(0)))
                turn.forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
    });

    it("mix two poses bone by bone", () => {
        expect(
            mixPoses({ head: [10, 0, 0] }, { neck: [0, 20, 0] }, 0.5)
        ).toEqual({
            head: [5, 0, 0],
            neck: [0, 10, 0],
        });
    });
});

describe("legsUnderHips", () => {
    it("sets a splayed leg straight down, the foot flat", () => {
        const leg = {
            meta: { nSrc: 3, nRender: 0, groups: [] },
            joints: [
                { name: "hip", parent: -1, humanoid: "leftUpperLeg" },
                { name: "knee", parent: 0, humanoid: "leftLowerLeg" },
                { name: "ankle", parent: 1, humanoid: "leftFoot" },
            ],
            // A vertex at the knee, one at the ankle, one at the toes.
            skinJoints: new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0]),
            skinWeights: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
        } as unknown as PersonData;
        // The thigh leans out by more than the shin.
        const at = new Float32Array([10, 90, 0, 18, 50, 0, 22, 10, 0]);
        const p = new Float32Array([18, 50, 0, 22, 10, 0, 22, 10, 12]);
        const pose = legsUnderHips(leg, at);
        expect(pose.leftUpperLeg[2]).toBeLessThan(0);
        const stood = posePerson(leg, p, at, pose);
        expect(stood[0]).toBeCloseTo(10, 3);
        expect(stood[3]).toBeCloseTo(10, 3);
        // The foot still points straight ahead.
        expect(stood[6]).toBeCloseTo(10, 3);
        expect(stood[8]).toBeCloseTo(12, 3);
    });
});
