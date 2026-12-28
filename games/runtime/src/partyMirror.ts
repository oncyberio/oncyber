/** One game in this frame. Only its own page can ask for a copy of
 * the next normal draw. Requests never advance the game clock. */
let game: PartyMirror | undefined;

export function connectPartyMirror(port: MessagePort) {
    if (
        !game ||
        typeof OffscreenCanvas === "undefined" ||
        !OffscreenCanvas.prototype.transferToImageBitmap
    ) {
        port.postMessage(null);
        port.close();
        return;
    }
    return game.listen(port);
}

export class PartyMirror {
    private port?: MessagePort;
    private requested = false;
    private copy?: OffscreenCanvas;

    constructor() {
        game?.dispose();
        game = this;
    }

    listen(port: MessagePort) {
        this.stop();
        this.port = port;
        const end = () => {
            if (this.port === port) this.stop();
        };
        port.onmessage = ({ data }) => {
            if (data === "stop") end();
            else if (data === "frame" && this.port === port)
                this.requested = true;
        };
        port.onmessageerror = end;
        port.addEventListener("close", end, { once: true });
        port.postMessage("ready");
        return end;
    }

    private stop() {
        if (this.port) {
            this.port.onmessage = this.port.onmessageerror = null;
            this.port.close();
        }
        this.port = undefined;
        this.copy = undefined;
        this.requested = false;
    }

    /** Copy before the browser discards the WebGL drawing buffer. Never
     * transfer the game's own canvas or let a failed copy end a round. */
    drawn(source: unknown) {
        if (!this.requested || !this.port) return;
        this.requested = false;
        let bitmap: ImageBitmap | undefined;
        try {
            if (
                !(
                    source instanceof OffscreenCanvas ||
                    source instanceof HTMLCanvasElement
                ) ||
                !source.width ||
                !source.height
            )
                throw new Error("No game canvas");
            const fit = Math.min(1, 640 / source.width, 360 / source.height);
            const width = Math.max(1, Math.round(source.width * fit));
            const height = Math.max(1, Math.round(source.height * fit));
            if (this.copy?.width !== width || this.copy.height !== height)
                this.copy = new OffscreenCanvas(width, height);
            const context = this.copy.getContext("2d");
            if (!context) throw new Error("No preview surface");
            context.drawImage(source, 0, 0, width, height);
            bitmap = this.copy.transferToImageBitmap();
            this.port.postMessage(bitmap, [bitmap]);
        } catch {
            bitmap?.close();
            this.port.postMessage(null);
            this.stop();
        }
    }

    dispose() {
        this.stop();
        if (game === this) game = undefined;
    }
}
