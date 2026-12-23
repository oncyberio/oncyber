import { isTrustedContentHostWindow } from "../../content-host/security";
import { frameTarget, fromFrame } from "../../frame/frameOrigin";
import origins from "../commerce/mainnet/origins.json";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import { gamePauseHeld } from "../contract/gamePause";
import { readBirds, type Sighting } from "./birds";

const list = GAME_MESSAGE_PREFIX + "bird-list";
const request = GAME_MESSAGE_PREFIX + "request-birds";
const observe = GAME_MESSAGE_PREFIX + "observe-bird";
const period = 25_000;

function reply(port: MessagePort, confirmed: boolean) {
    try {
        port.postMessage(confirmed ? "confirmed" : "closed");
    } finally {
        port.close();
    }
}

// The caller checks the hosted release and mounts after its initial load.
// A WindowProxy survives navigation, so the next load ends this visit.
export function watchBirds(
    frame: HTMLIFrameElement,
    paid: boolean,
    present: (s: Sighting, close: (confirmed: boolean) => void) => () => void
): () => void {
    const source = frame.contentWindow;
    const src = frame.src;
    let disposed = false;
    const trusted = () =>
        !disposed &&
        !!source &&
        frame.isConnected &&
        source === frame.contentWindow &&
        src === frame.src &&
        window.top === window &&
        window.location.origin === origins.preview &&
        isTrustedContentHostWindow();
    if (!trusted()) return () => {};

    const visible = () =>
        trusted() && !document.hidden && document.visibilityState === "visible";

    let snapshot: { at: number; rows: Sighting[] } | undefined;
    let reading: AbortController | undefined;
    let cancel: (() => void) | undefined;

    const current = () => {
        if (!snapshot) return;
        const age = Date.now() - snapshot.at;
        if (age >= 0 && age < 35_000) return snapshot.rows;
    };

    function announce() {
        if (!visible()) return;
        // An opaque frame has no addressable origin. Never send a transaction,
        // quote, wallet identifier or even the block number over this channel.
        const pairs = current()?.map(({ sanctuary, bird, name, place }) => ({
            sanctuary,
            bird,
            name,
            place,
        }));
        source.postMessage(
            {
                type: list,
                ...(pairs && { pairs }),
                paid: paid === true && !!pairs?.length,
            },
            frameTarget()
        );
    }

    // Only the host clock and tab visibility drive public RPC reads.
    async function refresh() {
        if (!visible() || reading) return;
        const at = Date.now();
        const controller = new AbortController();
        reading = controller;
        const deadline = setTimeout(() => controller.abort(), 10_000);
        try {
            const rows = await readBirds(controller.signal);
            if (!controller.signal.aborted && visible())
                snapshot = { at, rows };
            else snapshot = undefined;
        } catch {
            snapshot = undefined;
        } finally {
            clearTimeout(deadline);
            reading = undefined;
            announce();
        }
    }

    function receive(event: MessageEvent) {
        if (!fromFrame(event, frame) || !event.isTrusted) return;
        const { data, ports } = event;
        if (data?.type === request) {
            if (!ports.length && Object.keys(data).length === 1) announce();
            return;
        }
        if (data?.type !== observe) return;
        if (ports.length !== 1) {
            ports.forEach((port) => port.close());
            return;
        }
        const [port] = ports;
        const row = current()?.find(
            (s) => data.sanctuary === s.sanctuary && data.bird === s.bird
        );
        if (
            paid !== true ||
            !row ||
            cancel ||
            Object.keys(data).length !== 3 ||
            !Object.hasOwn(data, "bird") ||
            !Object.hasOwn(data, "sanctuary") ||
            !visible() ||
            !document.hasFocus() ||
            document.activeElement !== frame ||
            !navigator.userActivation?.isActive ||
            gamePauseHeld()
        )
            return reply(port, false);

        // No message from the game can approve an observation. Only the
        // trusted dialog can report that the matching receipt was verified.
        let destroy: (() => void) | undefined;
        const stop = () => finish(false);
        const finish = (confirmed: boolean) => {
            if (cancel !== stop) return;
            cancel = undefined;
            clearTimeout(expiry);
            reply(port, confirmed === true && trusted());
            destroy?.();
            announce();
        };
        cancel = stop;
        const expiry = setTimeout(stop, 300_000);
        try {
            const dispose = present(row, finish);
            if (cancel === stop) destroy = dispose;
            else dispose();
        } catch {
            stop();
        }
    }

    function visibility() {
        // A wallet or login handoff may briefly hide the tab. Suspend public
        // reads and clear stale prices without dismissing the trusted dialog.
        if (visible()) void refresh();
        else {
            snapshot = undefined;
            reading?.abort();
        }
    }
    function dispose() {
        if (disposed) return;
        disposed = true;
        clearInterval(clock);
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", dispose);
        frame.removeEventListener("load", dispose);
        document.removeEventListener("visibilitychange", visibility);
        reading?.abort();
        snapshot = undefined;
        cancel?.();
    }

    window.addEventListener("message", receive);
    window.addEventListener("pagehide", dispose);
    frame.addEventListener("load", dispose);
    document.addEventListener("visibilitychange", visibility);
    const clock = setInterval(refresh, period);
    void refresh();
    return dispose;
}
