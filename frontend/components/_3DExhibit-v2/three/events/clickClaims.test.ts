import { claimClicks, clickClaimed } from "./clickClaims";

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
