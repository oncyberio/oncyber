/**
 * A direct visit can outlive the tab's foreground time. A loaded iframe
 * that never greets us (for example a failed module request) needs a new
 * document. Never restart a game that has begun to prepare its world.
 */
export function watchGameStartup(
    frame: HTMLIFrameElement,
    direct: boolean,
    stalled: () => void
) {
    let heard = false;
    let retried = false;
    let closed = false;
    let high = 0;
    let silence: ReturnType<typeof setTimeout>;
    let idle: ReturnType<typeof setTimeout>;

    function cancel() {
        clearTimeout(silence);
        clearTimeout(idle);
    }
    function stop() {
        closed = true;
        cancel();
        frame.removeEventListener("load", loaded);
        document.removeEventListener("visibilitychange", visible);
    }
    function arm() {
        clearTimeout(idle);
        if (closed || (direct && document.hidden)) return;
        idle = setTimeout(
            () => {
                stop();
                stalled();
            },
            direct ? 25000 : 120000
        );
    }
    let loadedDocument = false;
    function loaded() {
        loadedDocument = true;
        if (closed || heard || document.hidden) return;
        clearTimeout(silence);
        // Module execution precedes load, but postMessage and load can
        // arrive in either order. Allow time for the SDK's hello retries.
        silence = setTimeout(
            () => {
                if (closed || heard || document.hidden) return;
                if (retried) {
                    stop();
                    stalled();
                    return;
                }
                retried = true;
                loadedDocument = false;
                arm();
                // Navigate just the silent frame. Keep the exact release URL,
                // sandbox and ref policy, and the page's existing listeners.
                frame.src = frame.src;
            },
            retried ? 10000 : 5000
        );
    }
    function visible() {
        cancel();
        if (document.hidden) return;
        arm();
        if (loadedDocument) loaded();
    }
    if (direct) {
        frame.addEventListener("load", loaded);
        document.addEventListener("visibilitychange", visible);
    }
    arm();
    return {
        stop,
        activity(value?: number) {
            if (closed) return;
            clearTimeout(silence);
            const advanced =
                Number.isFinite(value) && value > high && value <= 1;
            if (direct && (!heard || advanced)) arm();
            if (advanced) high = value;
            heard = true;
        },
    };
}
