/** @jest-environment jsdom */
import { receiptThumbnail } from "./receiptThumbnail";

test("a thumbnail request carries no account fields, only accepts the expected bitmap and expires on departure", async () => {
    jest.useFakeTimers();
    const frame = document.createElement("iframe");
    const signal = new AbortController();
    const closed = jest.fn();
    const channel = globalThis.MessageChannel;
    const bitmap = globalThis.ImageBitmap;
    class FakeBitmap {
        width = 512;
        height = 288;
        close = jest.fn();
    }
    const port = {
        onmessage: null as ((e: { data: unknown }) => void) | null,
        close: closed,
    };
    const reply = { close: jest.fn() };
    try {
        Object.assign(globalThis, {
            ImageBitmap: FakeBitmap,
            MessageChannel: class {
                port1 = port;
                port2 = reply;
            },
        });
        document.body.append(frame);
        const post = jest
            .spyOn(frame.contentWindow, "postMessage")
            .mockImplementation(() => {});
        const first = receiptThumbnail(frame, signal.signal);
        expect(post).toHaveBeenCalledWith("oncyber:receipt-thumbnail", "*", [
            reply,
        ]);
        port.onmessage({ data: "https://example.org/shot.jpg" });
        await expect(first).resolves.toBeUndefined();
        const oversized = new FakeBitmap();
        const next = receiptThumbnail(frame, signal.signal);
        port.onmessage({ data: oversized });
        await expect(next).resolves.toBeUndefined();
        expect(oversized.close).toHaveBeenCalledTimes(1);
        const late = receiptThumbnail(frame, signal.signal);
        jest.advanceTimersByTime(1000);
        await expect(late).resolves.toBeUndefined();
        const last = receiptThumbnail(frame, signal.signal);
        signal.abort();
        await expect(last).resolves.toBeUndefined();
        await expect(
            receiptThumbnail(frame, signal.signal)
        ).resolves.toBeUndefined();
        expect(post).toHaveBeenCalledTimes(4);
        expect(closed).toHaveBeenCalledTimes(4);
        post.mockRestore();
    } finally {
        frame.remove();
        Object.assign(globalThis, {
            MessageChannel: channel,
            ImageBitmap: bitmap,
        });
        jest.useRealTimers();
    }
});
