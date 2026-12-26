import { previewSite, shopSite } from "./previewSite";
export { previewSite, shopSite } from "./previewSite";
import { isTrustedContentHostWindow } from "../../../content-host/security";
import { fromFrame } from "../../../frame/frameOrigin";
import { GAME_MESSAGE_PREFIX } from "../../contract/gameContract";
import { showMoment } from "./panel";

export function readMoment(data: unknown) {
    if (!data || typeof data !== "object" || Object.keys(data).length !== 4)
        return null;
    const {
        type,
        kind: activity,
        score,
        cans,
    } = data as Record<string, unknown>;
    if (
        type !== GAME_MESSAGE_PREFIX + "moment" ||
        activity !== "gallery" ||
        typeof score !== "number" ||
        !Number.isSafeInteger(score) ||
        score < 0 ||
        score > 999999 ||
        typeof cans !== "number" ||
        !Number.isSafeInteger(cans) ||
        cans < 0 ||
        cans > 9999
    )
        return null;
    return { score, cans };
}

type Round = { score: number; cans: number };
type Host = {
    frame: HTMLIFrameElement;
    cover?: string;
    /** Shows the print, and answers with what takes it away again. */
    present?: (
        frame: ImageBitmap,
        round: Round,
        /** "collected" tells the game that this print is theirs now. */
        close: (result?: "collected") => void,
        cover?: string
    ) => (() => void) | void;
    /** What `present` sells it for. Without it, `present` is the trial. */
    cents?: number;
    busy: () => boolean;
    pause: () => () => void;
};

// The shop can take over a frame before React cleans up the preview.
// Only one receiver may handle its capture port or withdraw its offer.
const owners = new WeakMap<HTMLIFrameElement, () => void>();

export function mountMomentPreview({
    frame,
    cover,
    busy,
    pause,
    present,
    cents,
}: Host) {
    const allowed = () =>
        (present
            ? location.origin === shopSite()
            : previewSite(location.origin)) &&
        isTrustedContentHostWindow() &&
        window.top === window;
    if (!allowed()) return () => {};
    let release: (() => void) | undefined;
    let last = -Infinity;
    function receive(event: MessageEvent) {
        if (
            !fromFrame(event, frame) ||
            event.data?.type !== GAME_MESSAGE_PREFIX + "moment"
        )
            return;
        const [port] = event.ports;
        if (!port || event.ports.length !== 1) {
            event.ports.forEach((p) => p.close());
            return;
        }
        const offer = readMoment(event.data);
        if (
            !allowed() ||
            !offer ||
            release ||
            busy() ||
            document.hidden ||
            document.activeElement !== frame ||
            !navigator.userActivation?.isActive ||
            performance.now() - last < 1500
        ) {
            port.postMessage("unavailable");
            port.close();
            return;
        }
        last = performance.now();
        let destroy: (() => void) | undefined;
        let resume: (() => void) | undefined;
        let received = false;
        function close(result = "closed") {
            if (release !== close) return;
            release = undefined;
            clearTimeout(timer);
            port.postMessage(result);
            port.close();
            destroy?.();
            resume?.();
            if (frame.isConnected && !document.hidden)
                frame.focus({ preventScroll: true });
        }
        release = close;
        let timer = setTimeout(() => close("failed"), 12000);
        port.onmessageerror = () => close("failed");
        port.onmessage = ({ data }) => {
            if (data === "cancel") return close();
            if (!(data instanceof ImageBitmap)) return close("failed");
            try {
                if (
                    release !== close ||
                    received ||
                    !(
                        (data.width === 1000 && data.height === 800) ||
                        (data.width === 1064 && data.height === 1064)
                    ) ||
                    !allowed() ||
                    !frame.isConnected ||
                    busy() ||
                    document.hidden ||
                    document.activeElement !== frame
                )
                    return close("failed");
                received = true;
                clearTimeout(timer);
                timer = setTimeout(() => close(), present ? 540000 : 110000);
                resume = pause();
                destroy =
                    (present ?? showMoment)(
                        data,
                        offer,
                        // Buttons call it with their own events.
                        (result) =>
                            close(result === "collected" ? result : undefined),
                        cover
                    ) || undefined;
            } catch {
                close("failed");
            } finally {
                data.close();
            }
        };
        port.postMessage("capture");
    }
    const navigation = () => release?.();
    const visibility = () => {
        // A mobile wallet or Google sign-in may briefly background the tab.
        // Keep the live dialog through that handoff. Never start a capture hidden.
        if (document.hidden && !present) navigation();
    };
    const retire = () => {
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", navigation);
        document.removeEventListener("visibilitychange", visibility);
        frame.removeEventListener("load", navigation);
        navigation();
    };
    owners.get(frame)?.();
    owners.set(frame, retire);
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", navigation);
    document.addEventListener("visibilitychange", visibility);
    frame.addEventListener("load", navigation);
    // The only message to the opaque frame is what it may offer, and for how
    // much. The game shows the price. It can't set one.
    frame.contentWindow?.postMessage(
        {
            type: GAME_MESSAGE_PREFIX + "moments-ready",
            ...(present && cents
                ? { mode: "ethereum", cents }
                : { mode: present ? "sepolia" : "preview" }),
            printedCard: true,
        },
        "*"
    );
    return () => {
        if (owners.get(frame) !== retire) return;
        owners.delete(frame);
        frame.contentWindow?.postMessage(
            { type: GAME_MESSAGE_PREFIX + "moments-ready", mode: "off" },
            "*"
        );
        retire();
    };
}
