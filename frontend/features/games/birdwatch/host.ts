import { isTrustedContentHostWindow } from "../../content-host/security";
import { frameTarget, fromFrame } from "../../frame/frameOrigin";
import origins from "../commerce/mainnet/origins.json";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import { gamePauseHeld, subscribeGamePause } from "../contract/gamePause";
import { readBirdSnapshot, type Sighting } from "./birds";

const list = GAME_MESSAGE_PREFIX + "bird-list";
const request = GAME_MESSAGE_PREFIX + "request-birds";
const observe = GAME_MESSAGE_PREFIX + "observe-bird";
const focus = GAME_MESSAGE_PREFIX + "bird-focus";
type Snapshot = Awaited<ReturnType<typeof readBirdSnapshot>> & { at: number };
type Result = "closed" | "confirmed" | "leave";

function reply(port: MessagePort, result: Result) {
    try {
        port.postMessage(
            result === "confirmed" || result === "leave" ? result : "closed"
        );
    } finally {
        port.close();
    }
}

// The caller checks the hosted release and mounts after its initial load.
// A WindowProxy survives navigation, so the next load ends this visit.
export function watchBirds(
    frame: HTMLIFrameElement,
    paid: boolean,
    present: (s: Sighting, close: (confirmed: boolean) => void) => () => void,
    park = false,
    inline?: (
        s: Sighting,
        finish: (result: Result) => void,
        submitted: () => void
    ) => (() => void) | undefined
): () => void {
    const period = park ? 12_000 : 25_000;
    const maxAge = period + 10_000;
    const source = frame.contentWindow;
    const src = frame.src;
    let disposed = false;
    let suspended = false;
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
        !suspended &&
        trusted() &&
        !document.hidden &&
        document.visibilityState === "visible";

    let snapshot: Snapshot | undefined;
    let lastBlock = 0;
    let reading: AbortController | undefined;
    let cancel: (() => void) | undefined;
    let checkInline: (() => void) | undefined;

    const current = () => {
        if (!snapshot) return;
        const age = Date.now() - snapshot.at;
        if (age >= 0 && age < maxAge) return snapshot;
    };

    function announce() {
        if (!visible()) return;
        // Only public synchronisation data enters the park. Keep prices,
        // quotes, wallet identifiers and transactions on the host.
        const state = current();
        const pairs = state?.rows.map(({ sanctuary, bird, name, place }) => ({
            sanctuary,
            bird,
            name,
            place,
        }));
        source.postMessage(
            {
                type: list,
                ...(pairs && { pairs }),
                ...(park && state && { block: state.block, time: state.time }),
                paid: paid === true && !!pairs?.length,
            },
            frameTarget()
        );
    }

    // Only the host clock, a verified receipt and visibility drive reads.
    async function refresh() {
        if (!visible() || reading) return;
        const at = Date.now();
        const controller = new AbortController();
        reading = controller;
        const deadline = setTimeout(() => controller.abort(), 10_000);
        try {
            const next = await readBirdSnapshot(controller.signal);
            if (
                controller.signal.aborted ||
                !visible() ||
                next.block < lastBlock
            )
                throw Error("expired");
            lastBlock = next.block;
            snapshot = { at, ...next };
        } catch {
            if (reading === controller) snapshot = undefined;
        } finally {
            clearTimeout(deadline);
            if (reading === controller) {
                reading = undefined;
                checkInline?.();
                announce();
            }
        }
    }

    function receive(event: MessageEvent) {
        if (!fromFrame(event, frame) || !event.isTrusted) return;
        const { data, ports } = event;
        if (data?.type === request) {
            if (!ports.length && Object.keys(data).length === 1) announce();
            return;
        }
        const focusing = data?.type === focus;
        if (!focusing && data?.type !== observe) return;
        if (ports.length !== 1) {
            ports.forEach((port) => port.close());
            return;
        }
        const [port] = ports;
        const { bird, sanctuary } = data;
        const match = () => {
            const state = current();
            return state?.rows.find(
                (s) =>
                    sanctuary === s.sanctuary &&
                    bird === s.bird &&
                    s.block === state.block
            );
        };
        const row = match();
        if (
            paid !== true ||
            !row ||
            cancel ||
            Reflect.ownKeys(data).length !== 3 ||
            !Object.hasOwn(data, "type") ||
            !Object.hasOwn(data, "bird") ||
            !Object.hasOwn(data, "sanctuary") ||
            !visible() ||
            frame.inert ||
            !document.hasFocus() ||
            document.activeElement !== frame ||
            (focusing
                ? !park || !inline
                : !navigator.userActivation?.isActive) ||
            gamePauseHeld()
        )
            return reply(port, "closed");

        // A focus message can only invite a host-rendered control. The
        // game has no route to approve it or report a verified receipt.
        let destroy: (() => void) | undefined;
        let unsubscribe: (() => void) | undefined;
        let stale: ReturnType<typeof setTimeout>;
        let receiptOnly = false;
        const stop = () => finish("closed");
        const available = () =>
            visible() &&
            document.hasFocus() &&
            !gamePauseHeld() &&
            (receiptOnly || match()?.fee === row.fee);
        // The mint itself can move the bird. Once the host has submitted
        // that observation, the encounter no longer owns the receipt check.
        // A quote or a funding swap must still track the live bird.
        const submitted = () => {
            if (cancel !== stop || !destroy || !available()) return;
            receiptOnly = true;
            clearTimeout(stale);
        };
        const finish = (result: Result) => {
            if (cancel !== stop) return;
            cancel = undefined;
            clearTimeout(expiry);
            if (focusing) {
                checkInline = undefined;
                clearTimeout(stale);
                window.removeEventListener("blur", stop);
                unsubscribe?.();
                port.onmessage = null;
                if (!destroy || !available()) result = "closed";
            }
            try {
                reply(port, trusted() ? result : "closed");
            } finally {
                destroy?.();
            }
            if (result === "confirmed" && park) {
                // The observation may itself have moved the bird. Never
                // replay a list read before the verified transaction.
                invalidate();
                void refresh();
            }
            if (!focusing || result === "confirmed") announce();
        };
        cancel = stop;
        const expiry = setTimeout(stop, 300_000);
        try {
            const dispose = focusing
                ? inline(row, finish, submitted)
                : present(row, (confirmed) =>
                      finish(confirmed === true ? "confirmed" : "closed")
                  );
            if (cancel !== stop) return dispose?.();
            if (!dispose) return stop();
            destroy = dispose;
            if (focusing) {
                port.onmessage = ({ data }) => {
                    if (data === "cancel" && !receiptOnly) stop();
                };
                window.addEventListener("blur", stop);
                unsubscribe = subscribeGamePause((held) => {
                    if (held) stop();
                });
                // Only a matching, fresh public read can extend the display.
                // A stalled RPC must not leave an expired price on screen.
                checkInline = () => {
                    if (!available()) return stop();
                    if (receiptOnly) return;
                    clearTimeout(stale);
                    stale = setTimeout(stop, snapshot.at + maxAge - Date.now());
                };
                checkInline();
                if (cancel === stop) port.postMessage("inline");
            }
        } catch {
            stop();
        }
    }

    function invalidate() {
        snapshot = undefined;
        reading?.abort();
        reading = undefined;
    }
    function visibility() {
        // A wallet or login handoff may briefly hide the tab. Suspend public
        // reads and clear stale prices without dismissing the trusted dialog.
        if (visible()) void refresh();
        else {
            invalidate();
            checkInline?.();
        }
    }
    // A cached page keeps its JS heap and frame. Drop all invitations and
    // quotes on departure and require a fresh snapshot on return.
    function hide(event: PageTransitionEvent) {
        if (!event?.persisted) return dispose();
        suspended = true;
        clearTimeout(clock);
        invalidate();
        cancel?.();
    }
    function show(event: PageTransitionEvent) {
        if (!event.persisted || !suspended) return;
        if (!trusted()) return dispose();
        suspended = false;
        schedule();
        void refresh();
    }
    function dispose() {
        if (disposed) return;
        disposed = true;
        clearTimeout(clock);
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", hide);
        window.removeEventListener("pageshow", show);
        frame.removeEventListener("load", dispose);
        document.removeEventListener("visibilitychange", visibility);
        invalidate();
        cancel?.();
    }

    window.addEventListener("message", receive);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    frame.addEventListener("load", dispose);
    document.addEventListener("visibilitychange", visibility);
    // Let the new Ethereum head propagate for four seconds. Align to
    // slot time, so visitors joining at different times poll together.
    const offset = (1_606_824_023 + 4) * 1000;
    let clock: ReturnType<typeof setTimeout>;
    function schedule() {
        const delay = park
            ? period - ((((Date.now() - offset) % period) + period) % period)
            : period;
        clock = setTimeout(() => {
            if (disposed || suspended) return;
            schedule();
            void refresh();
        }, delay);
    }
    schedule();
    void refresh();
    return dispose;
}
