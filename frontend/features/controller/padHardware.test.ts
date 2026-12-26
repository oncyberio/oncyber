/** @jest-environment jsdom */
import { padHardware } from "./padHardware";

const reports: Uint8Array[] = [];
const device = {
    opened: true,
    vendorId: 0x054c,
    productId: 0x0ce6,
    // By cable: report 2, so the triggers' bytes start at 10 and 21.
    collections: [{ outputReports: [{ reportId: 0x02 }] }],
    open: async () => undefined,
    sendReport: async (_id: number, data: Uint8Array) => {
        reports.push(data);
    },
};
const RIGHT = 0x04,
    LEFT = 0x08;

afterEach(() => {
    Reflect.deleteProperty(document, "visibilityState");
    window.dispatchEvent(new Event("focus"));
    reports.length = 0;
});

test.each(["visibilitychange", "blur", "gamepaddisconnected"])(
    "%s ends a shake and keeps a steady trigger",
    async (event) => {
        Object.defineProperty(navigator, "hid", {
            configurable: true,
            value: {
                addEventListener() {},
                getDevices: async () => [device],
            },
        });
        expect(await padHardware.reopen()).toBe(true);
        await padHardware.play({
            left: { kind: "resist", from: 0.2, strength: 0.5 },
            right: { kind: "shake", strength: 0.5 },
        });
        expect(reports).toHaveLength(1);
        if (event === "visibilitychange") {
            Object.defineProperty(document, "visibilityState", {
                configurable: true,
                value: "hidden",
            });
            document.dispatchEvent(new Event(event));
        } else window.dispatchEvent(new Event(event));
        await new Promise((done) => setTimeout(done, 0));
        expect(reports).toHaveLength(2);
        // Only the right trigger is told anything, and it is told to let go.
        expect(reports[1][0] & (RIGHT | LEFT)).toBe(RIGHT);
        expect(reports[1][10]).toBe(0x05);
        if (event === "blur") {
            await padHardware.play({ right: { kind: "shake", strength: 1 } });
            expect(reports).toHaveLength(2);
        }
    }
);
