import { webcrypto } from "crypto";
import { browserKey } from "./browserKey";

const store = () => {
    const kept = new Map<string, string>();
    return {
        getItem: (name: string) => kept.get(name) ?? null,
        setItem: (name: string, value: string) => void kept.set(name, value),
    };
};
beforeAll(() => {
    Object.defineProperty(globalThis, "crypto", {
        value: webcrypto,
        configurable: true,
    });
});

it("is the same for every tab of a browser, for one day", () => {
    const kept = store();
    const noon = new Date("2026-12-26T12:00:00Z");
    const key = browserKey(kept, noon);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(browserKey(kept, new Date("2026-12-26T23:59:00Z"))).toBe(key);
    expect(browserKey(kept, new Date("2026-12-27T00:01:00Z"))).not.toBe(key);
    expect(browserKey(store(), noon)).not.toBe(key);
});

it("is left out where the browser keeps nothing", () => {
    expect(browserKey(null)).toBeUndefined();
    const blocked = {
        getItem: () => {
            throw new Error("blocked");
        },
        setItem: () => {},
    };
    expect(browserKey(blocked)).toBeUndefined();
});
