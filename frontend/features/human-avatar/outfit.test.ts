import { OUTFITS, clothGap, wearer } from "./outfit";
import type { PersonData } from "./person";

/** Only the joints and a few body vertices matter to what is worn. */
function body(): PersonData {
    const joint = (humanoid: string, at: [number, number, number]) => ({
        name: humanoid,
        parent: -1,
        at,
        humanoid,
    });
    return {
        meta: { nSrc: 3, nRender: 0, groups: [] },
        nHead: 1,
        // A head vertex, one on the chest, one on the forearm.
        neutral: new Float32Array([0, 165, 5, 0, 120, 10, 55, 142, 0]),
        joints: [
            joint("hips", [0, 92, 0]),
            joint("neck", [0, 144, 1]),
            joint("upperChest", [0, 116, -5]),
            joint("leftUpperArm", [17.6, 142, -3]),
            joint("leftHand", [70, 142, -3]),
            joint("leftUpperLeg", [8, 90.6, 0]),
            joint("leftFoot", [18, 7.4, -6]),
        ],
    } as unknown as PersonData;
}

describe("wearer", () => {
    const worn = wearer(body(), OUTFITS.tee);

    it("covers the chest with the top and leaves the throat bare", () => {
        expect(worn(0, 120, 10)?.piece).toBe("top");
        expect(worn(0, 146, 5)).toBeNull();
    });

    it("ends a short sleeve above the elbow", () => {
        expect(worn(25, 142, 0)?.piece).toBe("top");
        expect(worn(55, 142, 0)).toBeNull();
    });

    it("does not take a leg held out to the side for an arm", () => {
        expect(worn(22, 50, 0)?.piece).toBe("bottom");
    });

    it("puts shoes on the feet and a sole under them", () => {
        expect(worn(18, 5, 2)?.piece).toBe("shoes");
        expect(worn(18, 0.5, 2)?.piece).toBe("sole");
    });
});

describe("clothGap", () => {
    it("stands cloth off the body and leaves bare skin alone", () => {
        const gap = clothGap(body(), OUTFITS.tee);
        expect(gap[0]).toBe(0);
        expect(gap[1]).toBeGreaterThan(0);
        expect(gap[2]).toBe(0);
    });
});
