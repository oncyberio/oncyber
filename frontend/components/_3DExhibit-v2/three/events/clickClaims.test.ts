import {
    claimClicks,
    clickClaimed,
    offerClick,
    pressClaimed,
} from "./clickClaims";

test("the first to claim a click keeps it from the rest", () => {
    const first = jest.fn((click) => click === "tag");
    const second = jest.fn(() => true);
    const release = claimClicks(first);
    const releaseSecond = claimClicks(second);
    expect(clickClaimed("tag")).toBe(true);
    expect(second).not.toHaveBeenCalled();
    expect(clickClaimed("floor")).toBe(true);
    releaseSecond();
    expect(clickClaimed("floor")).toBe(false);
    release();
    expect(clickClaimed("tag")).toBe(false);
});

test("a claim that fails leaves the click to the space", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const release = claimClicks(() => {
        throw new Error("gone");
    });
    expect(clickClaimed("tag")).toBe(false);
    expect(error).toHaveBeenCalledTimes(1);
    release();
    error.mockRestore();
});

describe("the mouse, measured on the canvas", () => {
    const canvas = {
        getBoundingClientRect: () => ({
            left: 100,
            top: 50,
            width: 800,
            height: 400,
        }),
    } as Element;
    const press = (clientX: number, clientY: number) =>
        ({ clientX, clientY } as MouseEvent);

    test("asks whether a click there would be taken, and takes nothing", () => {
        const claim = jest.fn((_click, _peek?: boolean) => true);
        const release = claimClicks(claim);
        expect(pressClaimed(press(500, 150), canvas)).toBe(true);
        expect(claim).toHaveBeenCalledTimes(1);
        // Measured from the canvas's top left, as the engine's clicks are.
        expect(claim).toHaveBeenCalledWith(
            { normalized: { x: 0, y: -0.5 } },
            true
        );
        release();
        expect(pressClaimed(press(500, 150), canvas)).toBe(false);
    });

    test("a click that comes takes it for real", () => {
        const claim = jest.fn((_click, _peek?: boolean) => true);
        const release = claimClicks(claim);
        clickClaimed("tag");
        expect(claim).toHaveBeenLastCalledWith("tag", false);
        // One the engine doesn't hear, on the HTML layer over the canvas.
        expect(offerClick(press(900, 450), canvas)).toBe(true);
        expect(claim).toHaveBeenLastCalledWith(
            { normalized: { x: 1, y: 1 } },
            false
        );
        release();
        expect(offerClick(press(900, 450), canvas)).toBe(false);
    });

    test("no press or no canvas claims nothing", () => {
        const claim = jest.fn(() => true);
        const release = claimClicks(claim);
        expect(pressClaimed(undefined, canvas)).toBe(false);
        expect(pressClaimed(press(1, 1), undefined)).toBe(false);
        expect(offerClick(press(1, 1), undefined as any)).toBe(false);
        expect(claim).not.toHaveBeenCalled();
        release();
    });
});
