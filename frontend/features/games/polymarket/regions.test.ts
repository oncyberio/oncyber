import { tradingAccess } from "./regions";

describe("polymarket regions", () => {
    it("lets open countries trade", () => {
        expect(tradingAccess("MA")).toEqual({ trade: true, country: "MA" });
    });
    it("blocks and limits by country and region", () => {
        expect(tradingAccess("IR")).toMatchObject({
            trade: false,
            reason: "blocked",
        });
        expect(tradingAccess("US")).toMatchObject({
            trade: false,
            reason: "close-only",
        });
        expect(tradingAccess("UA", "43")).toMatchObject({ reason: "blocked" });
        expect(tradingAccess("CA", "on")).toMatchObject({
            reason: "close-only",
        });
        expect(tradingAccess("CA", "NS")).toMatchObject({ trade: true });
    });
    it("refuses when the place is unknown", () => {
        expect(tradingAccess(undefined)).toMatchObject({
            trade: false,
            reason: "unknown",
        });
    });
});
