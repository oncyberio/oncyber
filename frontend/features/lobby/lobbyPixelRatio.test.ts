import { lobbyPixelRatios } from "./lobbyPixelRatio";

test("computers supersample: 2x on 1x screens, 1.5x on Retina, at most 3", () => {
    expect(lobbyPixelRatios(1, false)).toEqual({
        nativePixelRatio: 1,
        supersampledPixelRatio: 2,
    });
    expect(lobbyPixelRatios(2, false)).toEqual({
        nativePixelRatio: 2,
        supersampledPixelRatio: 3,
    });
    expect(lobbyPixelRatios(3, false).supersampledPixelRatio).toBe(3);
});

test("phones draw at their native ratio, capped at 2", () => {
    expect(lobbyPixelRatios(3, true)).toEqual({
        nativePixelRatio: 2,
        supersampledPixelRatio: 2,
    });
    expect(lobbyPixelRatios(2, true).supersampledPixelRatio).toBe(2);
    expect(lobbyPixelRatios(0, true).supersampledPixelRatio).toBe(1);
});
