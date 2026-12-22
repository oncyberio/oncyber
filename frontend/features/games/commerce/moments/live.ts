import { mountMomentPreview } from "./bridge";
import { printTicket } from "../../../../../games/runtime/src/momentPrint";
import type { Capability } from "./sepolia/postcard";
import type { ReactNode } from "react";
import type { Offer } from "./sepolia/postcard";
import { takePrint, decodePrint } from "./handoff";

type Host = Parameters<typeof mountMomentPreview>[0];
function showWallet(
    host: Host,
    capability: Capability,
    canvas: HTMLCanvasElement,
    offer: Offer,
    close: () => void
) {
    const controller = new AbortController();
    const container = document.createElement("div");
    document.body.append(container);
    const previous = host.frame.inert;
    host.frame.inert = true;
    let dispose: (() => void) | undefined;
    void import("./sepolia/WalletPanel")
        .then(({ mountWallet }) => {
            if (!controller.signal.aborted)
                dispose = mountWallet(container, {
                    capability,
                    offer,
                    canvas,
                    close,
                    signal: controller.signal,
                });
        })
        .catch(() => {
            if (!controller.signal.aborted) close();
        });
    return () => {
        controller.abort();
        dispose?.();
        container.remove();
        host.frame.inert = previous;
        canvas.width = canvas.height = 0;
    };
}

export function prepareGuest(display: (view: ReactNode) => void) {
    return (host: Host) =>
        mountMomentPreview({
            ...host,
            present(frame, offer, close) {
                const canvas = document.createElement("canvas");
                printTicket(canvas, frame, offer.score, offer.cans);
                const controller = new AbortController();
                const previous = host.frame.inert;
                host.frame.inert = true;
                void import("./GuestPanel")
                    .then(({ guestPanel }) => {
                        if (!controller.signal.aborted)
                            display(
                                guestPanel({
                                    canvas,
                                    offer,
                                    close,
                                    signal: controller.signal,
                                })
                            );
                    })
                    .catch(() => {
                        if (!controller.signal.aborted) close();
                    });
                return () => {
                    controller.abort();
                    display(null);
                    host.frame.inert = previous;
                    canvas.width = canvas.height = 0;
                };
            },
        });
}

function attachWallet(host: Host, capability: Capability, signal: AbortSignal) {
    let removed = false,
        restored = false;
    let release: (() => void) | undefined;
    const detach = mountMomentPreview({
        ...host,
        busy: () => restored || host.busy(),
        present(frame, offer, close) {
            const canvas = document.createElement("canvas");
            printTicket(canvas, frame, offer.score, offer.cans);
            return showWallet(host, capability, canvas, offer, close);
        },
    });
    // Restoring a print can only open the preview. Authorization, funding
    // and publication all need new user gestures with the current identity.
    if (
        location.origin ===
            "https://oncyber-git-dev-commerce-oncyber.vercel.app" &&
        window.top === window &&
        host.frame.isConnected &&
        !host.busy()
    ) {
        const saved = takePrint(capability.account);
        if (saved) {
            restored = true;
            const resume = host.pause();
            let destroy: (() => void) | undefined;
            const close = () => {
                if (!restored) return;
                restored = false;
                clearTimeout(timer);
                destroy?.();
                resume();
                host.frame.removeEventListener("load", close);
                window.removeEventListener("pagehide", close);
                if (!removed && host.frame.isConnected && !document.hidden)
                    host.frame.focus({ preventScroll: true });
            };
            const timer = setTimeout(close, 540000);
            release = close;
            host.frame.addEventListener("load", close);
            window.addEventListener("pagehide", close);
            void decodePrint(saved.png)
                .then((canvas) => {
                    if (
                        !restored ||
                        signal.aborted ||
                        removed ||
                        !host.frame.isConnected
                    )
                        return close();
                    destroy = showWallet(
                        host,
                        capability,
                        canvas,
                        saved.offer,
                        close
                    );
                })
                .catch(close);
        }
    }
    return () => {
        removed = true;
        release?.();
        detach();
    };
}

export async function post<T>(body: unknown, signal: AbortSignal): Promise<T> {
    const response = await fetch("/api/commerce/moments", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json", "X-OC-Moment": "1" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal,
    });
    if (!response.ok) throw Error("Unavailable");
    return response.json();
}
export async function prepareHost(account: string, signal: AbortSignal) {
    const capability = await verifiedApp(account, signal);
    if (capability)
        return (host: Host) => attachWallet(host, capability, signal);
}

export async function openGameWallet(
    account: string,
    restore: boolean,
    signal: AbortSignal,
    changed: () => void
) {
    const capability = await verifiedApp(account, signal);
    if (!capability || signal.aborted) return;
    const { connectGameWallet } = await import("./sepolia/GameWallet");
    return connectGameWallet(capability, restore, signal, changed);
}

async function verifiedApp(account: string, signal: AbortSignal) {
    const preflight = new AbortController();
    const abort = () => preflight.abort();
    if (signal.aborted) return;
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 12000);
    let capability: Capability;
    try {
        capability = await post<Capability>(
            { action: "available" },
            preflight.signal
        );
    } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
    }
    if (
        signal.aborted ||
        capability?.account !== account ||
        !capability.appId ||
        !/^0x[0-9a-fA-F]{40}$/.test(capability.issuer) ||
        /^0x0{40}$/i.test(capability.issuer) ||
        /^0x0{40}$/i.test(capability.contract) ||
        !/^0x[0-9a-fA-F]{40}$/.test(capability.contract) ||
        !["google", "wallet"].includes(capability.method)
    )
        return;
    return capability;
}
