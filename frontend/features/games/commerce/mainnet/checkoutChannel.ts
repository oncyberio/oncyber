import origins from "./origins.json";
import type { Offer } from "../social/bridge";

const path = "/games/luna-luna-1987/checkout";
const hello = "oncyber:lemonade:open:";
const ready = "oncyber:lemonade:ready:";
const lifetime = 5 * 60_000;
const uuid =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// A preview is an untrusted caller even if its hostname looks right. It
// may ask to open the fixed lemonade review. It supplies no payment terms.
export function previewOrigin(origin: string) {
    return /^https:\/\/oncyber-(?:git-[a-z0-9-]{1,42}|[a-z0-9]{9})-oncyber\.vercel\.app$/.test(
        origin
    );
}

function selected(host: string) {
    return host === origins.preview || host === origins.production;
}

export function openCheckout(host: string, finish: (paid: boolean) => void) {
    if (
        !selected(host) ||
        host === location.origin ||
        !previewOrigin(location.origin) ||
        window !== window.top
    )
        return null;
    const id = crypto.randomUUID();
    let popup: Window | null;
    try {
        popup = window.open(
            host + path + "#" + id,
            "_blank",
            "popup,width=364,height=785"
        );
    } catch {
        return null;
    }
    if (!popup) return null;

    let channel: MessagePort | undefined;
    let done = false;
    const end = (result?: boolean) => {
        if (done) return;
        done = true;
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", cancel);
        clearInterval(watch);
        clearTimeout(expiry);
        channel?.close();
        // A settled checkout closes itself after the success animation.
        if (!result && !popup.closed) popup.close();
        if (result !== undefined) finish(result);
    };
    const cancel = () => end();
    const receive = (e: MessageEvent) => {
        if (
            channel ||
            e.source !== popup ||
            e.origin !== host ||
            e.data !== ready + id ||
            e.ports.length !== 1
        )
            return;
        window.removeEventListener("message", receive);
        channel = e.ports[0];
        channel.onmessage = ({ data }) => end(data === true);
        channel.onmessageerror = () => end(false);
    };
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", cancel);
    const expiry = setTimeout(() => end(false), lifetime);
    const watch = setInterval(() => {
        if (popup.closed) return end(false);
        // Wait for hydration on the trusted origin. Never post to "*".
        if (!channel) popup.postMessage(hello + id, host);
    }, 400);
    return {
        close: cancel,
        focus: () => {
            if (!done) popup.focus();
        },
    };
}

// Only a fresh top-level window with the matching opener can start a
// review. Drop the opener before mounting any sign-in or wallet UI. The
// private reply port carries one boolean after receipt verification.
export function listenForCheckout(
    host: string,
    start: (offer: Offer) => void,
    stop: () => void
) {
    const opener: Window | null = window.opener;
    const id = location.hash.slice(1);
    if (
        !opener ||
        window !== window.top ||
        !selected(host) ||
        location.origin !== host ||
        !uuid.test(id)
    ) {
        stop();
        return () => {};
    }
    let port: MessagePort | undefined;
    const finish = (paid: boolean) => {
        if (!port) return;
        port.postMessage(paid);
        port.close();
        port = undefined;
    };
    const receive = (e: MessageEvent) => {
        if (
            e.source !== opener ||
            !previewOrigin(e.origin) ||
            e.origin === host ||
            e.data !== hello + id ||
            e.ports.length
        )
            return;
        window.removeEventListener("message", receive);
        const { port1, port2 } = new MessageChannel();
        port = port1;
        window.opener = null;
        history.replaceState(history.state, "", path);
        opener.postMessage(ready + id, e.origin, [port2]);
        start({
            action: "buy",
            product: "lemonade",
            request: id,
            finish: (result) => finish(result.ok === true),
        });
    };
    const close = () => {
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", close);
        finish(false);
        stop();
    };
    const timer = setTimeout(close, lifetime);
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", close);
    return () => {
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", close);
        finish(false);
    };
}
