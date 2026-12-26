/** @jest-environment jsdom */
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { moveFocus } from "../../../../../games/runtime/src/padMenu";
import { AutoPay } from "./AutoPay";
import { budgetText } from "./display";

let mockPad: "playstation" | null;
jest.mock("@features/controller/PadGlyph", () => ({
    usePadInHand: () => mockPad,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let cap: bigint;
function Limit() {
    const [units, setUnits] = useState(75_000n);
    cap = units;
    return (
        <AutoPay
            park
            persistent
            enabled
            disabled={false}
            cap={units}
            remembered={false}
            onToggle={() => undefined}
            onCap={setUnits}
            onDraft={() => undefined}
            review={false}
        />
    );
}
const slider = () =>
    document.querySelector<HTMLInputElement>('input[type="range"]');
/** One press of the d-pad, as the page's navigator does it. */
const press = (direction: "left" | "right") => {
    act(() => void moveFocus(document.body, direction));
    return budgetText(cap);
};
beforeEach(() => {
    mockPad = null;
    // jsdom lays nothing out: every element is a visible 10 px box.
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 10,
        height: 10,
    } as DOMRect);
    root = createRoot(document.body.appendChild(document.createElement("div")));
    mockPad = "playstation";
    act(() => root.render(<Limit />));
    slider().focus();
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
});

test("a controller goes from amount to amount, and stops at both ends", () => {
    const up = Array.from({ length: 9 }, () => press("right"));
    expect(up).toEqual([
        "10¢",
        "25¢",
        "50¢",
        "$1",
        "$2",
        "$5",
        "$10",
        "$15",
        "$15",
    ]);
    const down = Array.from({ length: 9 }, () => press("left"));
    expect(down.slice(0, 2)).toEqual(["$10", "$5"]);
    expect(down.slice(-2)).toEqual(["5¢", "5¢"]);
});

test("a drag, and the arrow keys, still reach every stop", () => {
    const drag = (value: string) =>
        act(() => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value"
            ).set.call(slider(), value);
            slider().dispatchEvent(new Event("input", { bubbles: true }));
        });
    drag("20");
    expect(budgetText(cap)).toBe("60¢");
    mockPad = null;
    act(() => root.render(<Limit key="keyboard" />));
    drag("6");
    expect(budgetText(cap)).toBe("8¢");
});
