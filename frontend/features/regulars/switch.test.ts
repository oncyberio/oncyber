/** @jest-environment node */
import { REGULARS_DRAW, regularsDraw, regularsFromKit } from "./switch";

test("the Regulars draw from the kit unless a page asks for their files", () => {
    expect(regularsFromKit(undefined)).toBe(true);
    expect(regularsFromKit("")).toBe(true);
    expect(regularsFromKit("?renderer=webgl")).toBe(true);
    expect(regularsFromKit("?regulars=kit")).toBe(true);
    expect(regularsFromKit("?regulars=files")).toBe(false);
    expect(regularsFromKit("?show=crowd&regulars=files")).toBe(false);
    // Either way of drawing from the kit is the kit.
    expect(regularsFromKit("?regulars=looks")).toBe(true);
    expect(regularsFromKit("?regulars=one")).toBe(true);
});

test("a page that does not say gets one draw for each look", () => {
    expect(REGULARS_DRAW).toBe("looks");
    expect(regularsDraw(undefined)).toBe(REGULARS_DRAW);
    expect(regularsDraw("")).toBe(REGULARS_DRAW);
    expect(regularsDraw("?renderer=webgl")).toBe(REGULARS_DRAW);
    expect(regularsDraw("?regulars=kit")).toBe(REGULARS_DRAW);
    expect(regularsDraw("?regulars=files")).toBe(REGULARS_DRAW);
});

test("a page can ask for one draw for all or one draw for each look", () => {
    expect(regularsDraw("?regulars=looks")).toBe("looks");
    expect(regularsDraw("?regulars=one")).toBe("one");
    expect(regularsDraw("?show=crowd&regulars=one")).toBe("one");
});
