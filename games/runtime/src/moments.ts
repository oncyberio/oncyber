// A game may offer a souvenir. The page decides whether to ask for its
// pixels, and never gives the frame an account, wallet, order or signature.
import { GAME_MESSAGE_PREFIX } from "./contract.ts";
export { printTicket } from "./momentPrint.ts";
import { pageOrigin } from "./pageOrigin.ts";

export type Moment = { kind: "gallery"; score: number; cans: number };
export type MomentResult = "closed" | "unavailable" | "busy" | "failed";

export function connectMoments(win: Window = window) {
    const origin = pageOrigin(win.location);
    let mode: "off" | "preview" | "sepolia" = "off";
    let printedCard = false;
    let disposed = false;
    let cancel: (() => void) | undefined;
    const ready = (event: MessageEvent) => {
        if (
            event.source === win.parent &&
            event.origin === origin &&
            win !== win.parent &&
            event.data?.type === GAME_MESSAGE_PREFIX + "moments-ready"
        ) {
            const next = event.data.mode;
            printedCard = event.data.printedCard === true;
            mode =
                next === "sepolia"
                    ? "sepolia"
                    : next === "preview" || next === undefined
                    ? "preview"
                    : "off";
            if (mode === "off") cancel?.();
        }
    };
    win.addEventListener("message", ready);

    return {
        get available() {
            return mode !== "off" && !disposed;
        },
        get acceptsPrint() {
            return printedCard && mode !== "off" && !disposed;
        },
        get canMint() {
            return mode === "sepolia" && !disposed;
        },
        open(
            { kind, score, cans }: Moment,
            capture: () => Promise<ImageBitmap>
        ): Promise<MomentResult> {
            if (mode === "off" || disposed)
                return Promise.resolve("unavailable");
            if (cancel) return Promise.resolve("busy");
            return new Promise((resolve) => {
                const { port1, port2 } = new MessageChannel();
                let requested = false;
                let done = false;
                const finish = (status: MomentResult) => {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    port1.close();
                    cancel = undefined;
                    resolve(status);
                };
                let timer = setTimeout(() => finish("unavailable"), 5000);
                cancel = () => {
                    port1.postMessage("cancel");
                    finish("closed");
                };
                port1.onmessageerror = () => finish("failed");
                port1.onmessage = async ({ data }) => {
                    if (done) return;
                    if (
                        data === "closed" ||
                        data === "unavailable" ||
                        data === "failed"
                    )
                        return finish(data);
                    if (data !== "capture" || requested) return;
                    requested = true;
                    clearTimeout(timer);
                    timer = setTimeout(
                        () => cancel?.(),
                        mode === "sepolia" ? 550000 : 120000
                    );
                    let frame: ImageBitmap | undefined;
                    try {
                        frame = await capture();
                        if (!done) port1.postMessage(frame, [frame]);
                    } catch {
                        port1.postMessage("cancel");
                        finish("failed");
                    } finally {
                        frame?.close();
                    }
                };
                try {
                    win.parent.postMessage(
                        {
                            type: GAME_MESSAGE_PREFIX + "moment",
                            kind,
                            score,
                            cans,
                        },
                        origin,
                        [port2]
                    );
                } catch {
                    port2.close();
                    finish("failed");
                }
            });
        },
        cancel() {
            cancel?.();
        },
        dispose() {
            disposed = true;
            cancel?.();
            win.removeEventListener("message", ready);
        },
    };
}
