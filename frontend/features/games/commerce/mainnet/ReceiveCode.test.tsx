/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { TextEncoder } from "util";
import { ReceiveCode } from "./ReceiveCode";
import { OUSD, RECIPIENT } from "./terms";

const owner = "0x0123456789abcdefABCDEF0123456789abcdefAB";
const host = document.createElement("div");
const writeText = jest.fn();
let root: ReturnType<typeof createRoot>;

const overrides = [
    [globalThis, "TextEncoder", TextEncoder],
    [globalThis, "IS_REACT_ACT_ENVIRONMENT", true],
    [navigator, "clipboard", { writeText }],
] as const;
const initial = overrides.map(([target, key]) =>
    Object.getOwnPropertyDescriptor(target, key)
);

beforeAll(() => {
    for (const [target, key, value] of overrides)
        Object.defineProperty(target, key, { configurable: true, value });
});

afterAll(() => {
    overrides.forEach(([target, key], i) => {
        if (initial[i]) Object.defineProperty(target, key, initial[i]);
        else Reflect.deleteProperty(target, key);
    });
});

beforeEach(() => {
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    writeText.mockReset();
});

test("the local QR, address and Copy button use the exact same recipient", async () => {
    await act(async () => root.render(<ReceiveCode owner={owner} />));
    const svg = await require("qrcode").toString(owner, {
        type: "svg",
        margin: 4,
        errorCorrectionLevel: "M",
    });
    expect(host.querySelector<HTMLImageElement>(".symbol img").src).toBe(
        "data:image/svg+xml," + encodeURIComponent(svg)
    );
    expect(host.querySelector("code").textContent).toBe(owner);
    expect(host.textContent).toContain("OUSD on Tempo only");
    await act(async () => host.querySelector("button").click());
    expect(writeText).toHaveBeenCalledWith(owner);
    expect(host.textContent).toContain("Address copied");
    const other = "0x" + "89".repeat(20);
    await act(async () => root.render(<ReceiveCode owner={other} />));
    expect(host.textContent).not.toContain("Address copied");
    expect(host.querySelector("code").textContent).toBe(other);
    expect(host.querySelector<HTMLImageElement>(".symbol img").src).not.toBe(
        "data:image/svg+xml," + encodeURIComponent(svg)
    );
});

test.each(["", "0x" + "0".repeat(40), RECIPIENT, OUSD])(
    "unsafe recipient %s cannot be copied or scanned",
    (owner) => {
        act(() => root.render(<ReceiveCode owner={owner} />));
        expect(host.childElementCount).toBe(0);
    }
);

test("the full address stays available if QR loading or clipboard access fails", async () => {
    writeText.mockRejectedValueOnce(Error("clipboard"));
    await act(async () => root.render(<ReceiveCode owner={owner} />));
    await act(async () => {
        host.querySelector(".symbol img").dispatchEvent(new Event("error"));
        host.querySelector("button").click();
    });
    expect(host.textContent).toContain("QR unavailable");
    expect(host.textContent).toContain("Select the address");
    expect(host.querySelector("code").textContent).toBe(owner);
});
