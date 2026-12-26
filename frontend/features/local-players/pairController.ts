import { freeSlot, joinLocalPlayer } from "@features/controller/localPlayers";
import type { LocalSession } from "./LocalPlayers";

async function send(body: object, signal?: AbortSignal) {
    const response = await fetch("/api/local-players/pair", {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
        keepalive: !signal,
    });
    if (!response.ok) throw new Error("Pairing unavailable");
    return response.json();
}

function pause(signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
            signal.removeEventListener("abort", abort);
            resolve();
        }, 2000);
        function abort() {
            window.clearTimeout(timer);
            reject(signal.reason);
        }
        signal.addEventListener("abort", abort, { once: true });
    });
}

// Only the phone can approve a name. Keep the separate poll secret off the QR.
export const pairController: NonNullable<LocalSession["pair"]> = async (
    controller,
    show,
    signal,
    avatar
) => {
    signal.throwIfAborted();
    const player = freeSlot();
    if (!player) throw new Error("No free seat");
    const { id, hostKey, phoneKey, expiresAt } = await send(
        { action: "create", player },
        signal
    );
    const ticket = { id, hostKey };
    try {
        const url = new URL("/join-player", location.origin);
        url.hash = id + "." + phoneKey;
        show({
            url: url.href,
            expiresAt,
            screen: id.slice(0, 4).toUpperCase(),
        });
        while (Date.now() < expiresAt) {
            signal.throwIfAborted();
            await pause(signal);
            const result = await send({ action: "poll", ...ticket }, signal);
            signal.throwIfAborted();
            if (Date.now() >= expiresAt || freeSlot() !== player)
                throw new Error("expired");
            if (result.state === "waiting") continue;
            if (
                result.state !== "approved" ||
                typeof result.name !== "string" ||
                !result.name.trim()
            )
                throw new Error(result.state);
            joinLocalPlayer(
                controller,
                avatar,
                result.name.trim().slice(0, 64)
            );
            return;
        }
        throw new Error("expired");
    } catch (error) {
        void send({ action: "cancel", ...ticket }).catch(() => {});
        throw error;
    }
};
