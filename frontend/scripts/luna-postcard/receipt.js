// dev-commerce only, inside the existing opaque game sandbox. No DOM
// overlay, chat, account data or network access. Draw once after payment.
window.addEventListener("message", (event) => {
    if (
        event.source !== parent ||
        parent === window ||
        event.origin !== new URL(location.href).origin ||
        event.data !== "oncyber:receipt-thumbnail" ||
        event.ports.length !== 1
    )
        return;
    const [port] = event.ports;
    const source = document.getElementById("cam");
    if (!(source instanceof HTMLCanvasElement) || document.hidden)
        return port.close();
    const copy = document.createElement("canvas");
    copy.width = 256;
    copy.height = 144;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    let attempts = 0;
    function grab() {
        if (!ctx || !source.isConnected || document.hidden) return port.close();
        try {
            // A throttled renderer may skip this frame and WebGL can clear
            // its buffer. Wait for a drawn frame without touching the renderer.
            const w = Math.min(source.width, (source.height * 16) / 9),
                h = (w * 9) / 16;
            ctx.drawImage(
                source,
                (source.width - w) / 2,
                (source.height - h) / 2,
                w,
                h,
                0,
                0,
                256,
                144
            );
            const pixels = ctx.getImageData(0, 72, 256, 1).data;
            if (!pixels.some((v, i) => i % 4 !== 3 && v > 8)) {
                if (++attempts < 4) return requestAnimationFrame(grab);
                return port.close();
            }
            createImageBitmap(copy)
                .then((bitmap) => {
                    try {
                        port.postMessage(bitmap, [bitmap]);
                    } finally {
                        bitmap.close();
                    }
                })
                .catch(() => {})
                .finally(() => port.close());
        } catch {
            port.close();
        }
    }
    requestAnimationFrame(grab);
});
