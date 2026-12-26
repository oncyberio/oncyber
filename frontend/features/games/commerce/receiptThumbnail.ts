// A single-use port to the current preview. Accept no URLs, HTML or
// encoded bytes from the game. Only the host encodes the small local JPEG.
export function receiptThumbnail(
    frame: HTMLIFrameElement,
    signal: AbortSignal
) {
    return new Promise<string | undefined>((resolve) => {
        if (
            typeof ImageBitmap === "undefined" ||
            typeof MessageChannel === "undefined" ||
            !frame.isConnected ||
            !frame.contentWindow ||
            signal.aborted ||
            document.hidden
        )
            return resolve(undefined);
        const { port1, port2 } = new MessageChannel();
        const cancel = () => finish();
        function finish(image?: string) {
            clearTimeout(timer);
            signal.removeEventListener("abort", cancel);
            port1.close();
            resolve(image);
        }
        const timer = setTimeout(cancel, 1000);
        signal.addEventListener("abort", cancel, { once: true });
        port1.onmessageerror = cancel;
        port1.onmessage = ({ data }) => {
            if (!(data instanceof ImageBitmap)) return cancel();
            try {
                if (
                    data.width !== 256 ||
                    data.height !== 144 ||
                    signal.aborted ||
                    document.hidden ||
                    !frame.isConnected
                )
                    return cancel();
                const canvas = document.createElement("canvas");
                canvas.width = 256;
                canvas.height = 144;
                canvas.getContext("2d").drawImage(data, 0, 0);
                finish(canvas.toDataURL("image/jpeg", 0.76));
            } catch {
                cancel();
            } finally {
                data.close();
            }
        };
        try {
            frame.contentWindow.postMessage("oncyber:receipt-thumbnail", "*", [
                port2,
            ]);
        } catch {
            port2.close();
            cancel();
        }
    });
}
