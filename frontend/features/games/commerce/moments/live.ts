import { mountMomentPreview } from "./bridge";
import { printTicket } from "../../../../../games/runtime/src/momentPrint";
import type { Capability } from "./sepolia/postcard";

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
    return (host: Parameters<typeof mountMomentPreview>[0]) =>
        mountMomentPreview({
            ...host,
            present(frame, offer, close) {
                const canvas = document.createElement("canvas");
                printTicket(canvas, frame, offer.score, offer.cans);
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
            },
        });
}
