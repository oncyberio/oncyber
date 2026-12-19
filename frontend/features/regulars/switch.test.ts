/** @jest-environment node */
import { regularsFromKit } from "./switch";

test("the Regulars draw from the kit unless a page asks for their files", () => {
    expect(regularsFromKit(undefined)).toBe(true);
    expect(regularsFromKit("")).toBe(true);
    expect(regularsFromKit("?renderer=webgl")).toBe(true);
    expect(regularsFromKit("?regulars=kit")).toBe(true);
    expect(regularsFromKit("?regulars=files")).toBe(false);
    expect(regularsFromKit("?show=crowd&regulars=files")).toBe(false);
});
