/** One game in this frame. Only its own page can ask for a copy of
 * the next normal draw. Requests never advance the game clock. */
let game: PartyMirror | undefined;

export type CastHud = (
    context: OffscreenCanvasRenderingContext2D,
    width: number,
    height: number
) => void;

export function connectPartyMirror(
    port: MessagePort,
    cast = false,
    hud?: CastHud
) {
    if (
        !game ||
        typeof OffscreenCanvas === "undefined" ||
        !OffscreenCanvas.prototype.transferToImageBitmap
    ) {
        port.postMessage(null);
        port.close();
        return;
    }
    return game.listen(port, cast, hud);
}

export class PartyMirror {
    private preview = new MirrorSurface(640, 360);
    private tv = new MirrorSurface(1920, 1080);

    constructor() {
        game?.dispose();
        game = this;
    }

    listen(port: MessagePort, cast = false, hud?: CastHud) {
        return cast ? this.tv.listen(port, hud) : this.preview.listen(port);
    }

    drawn(source: unknown) {
        this.preview.drawn(source);
        this.tv.drawn(source);
    }

    dispose() {
        this.preview.stop();
        this.tv.stop();
        if (game === this) game = undefined;
    }
}

// Cast and the party mini-player may coexist. Give each exactly one
// independently cancellable request. Never queue frames or tick twice.
class MirrorSurface {
    private port?: MessagePort;
    private requested = false;
    private copy?: OffscreenCanvas;
    private hud?: CastHud;

    private width: number;
    private height: number;
    constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
    }

    listen(port: MessagePort, hud?: CastHud) {
        this.stop();
        this.hud = hud;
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

    stop() {
        if (this.port) {
            this.port.onmessage = this.port.onmessageerror = null;
            this.port.close();
        }
        this.port = undefined;
        this.copy = undefined;
        this.hud = undefined;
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
            const fit = Math.min(
                1,
                this.width / source.width,
                this.height / source.height
            );
            const width = Math.max(1, Math.round(source.width * fit));
            const height = Math.max(1, Math.round(source.height * fit));
            if (this.copy?.width !== width || this.copy.height !== height)
                this.copy = new OffscreenCanvas(width, height);
            const context = this.copy.getContext("2d");
            if (!context) throw new Error("No preview surface");
            context.drawImage(source, 0, 0, width, height);
            if (this.hud) {
                context.save();
                try {
                    this.hud(context, width, height);
                } catch {
                    this.hud = undefined;
                } finally {
                    context.restore();
                }
            }
            bitmap = this.copy.transferToImageBitmap();
            this.port.postMessage(bitmap, [bitmap]);
        } catch {
            bitmap?.close();
            this.port.postMessage(null);
            this.stop();
        }
    }
}
