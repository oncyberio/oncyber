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

type Host = {
    frame: HTMLIFrameElement;
    cover?: string;
    present?: typeof showMoment;
    busy: () => boolean;
    pause: () => () => void;
};

// The simulator has no provider, account, transaction or upload capability.
// The production site, dev, embeds and unrelated previews never offer it.
export function previewSite(origin: string) {
    if (origin === "https://oncyber-git-dev-commerce-oncyber.vercel.app")
        return true;
    return /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(
        origin
    );
}

export function mountMomentPreview({
    frame,
    cover,
    busy,
    pause,
    present,
}: Host) {
    const allowed = () =>
        (present
            ? location.origin ===
              "https://oncyber-git-dev-commerce-oncyber.vercel.app"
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
                    data.width !== 1000 ||
                    data.height !== 800 ||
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
                destroy = (present ?? showMoment)(
                    data,
                    offer,
                    () => close(),
                    cover
                );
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
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", navigation);
    document.addEventListener("visibilitychange", visibility);
    frame.addEventListener("load", navigation);
    // The only message to the opaque frame is a public capability flag.
    frame.contentWindow?.postMessage(
        {
            type: GAME_MESSAGE_PREFIX + "moments-ready",
            mode: present ? "sepolia" : "preview",
        },
        "*"
    );
    return () => {
        frame.contentWindow?.postMessage(
            { type: GAME_MESSAGE_PREFIX + "moments-ready", mode: "off" },
            "*"
        );
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", navigation);
        document.removeEventListener("visibilitychange", visibility);
        frame.removeEventListener("load", navigation);
        navigation();
    };
}
