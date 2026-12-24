import type { BirdSession, Receipt } from "./session";

// Public heads are wake-ups only. No addresses, transactions or wallet
// credentials go to this socket. The session verifies every receipt over HTTP.
export async function readReceipt(
    client: Pick<BirdSession, "check">,
    signal: AbortSignal,
    attempts: number
): Promise<Receipt | undefined> {
    let socket: WebSocket;
    let listening = false;
    let subscription: string;
    let lastHead = 0;
    let wake: (() => void) | undefined;
    // Allow at most three extra reads without shortening the normal fallback.
    let early = 3;
    function stop() {
        wake?.();
        if (!socket) return;
        socket.onopen = socket.onmessage = null;
        socket.close();
        socket = undefined;
    }
    function listen() {
        listening = true;
        try {
            socket = new WebSocket("wss://ethereum-rpc.publicnode.com");
            socket.onopen = () => {
                socket.send(
                    JSON.stringify({
                        jsonrpc: "2.0",
                        id: 1,
                        method: "eth_subscribe",
                        params: ["newHeads"],
                    })
                );
            };
            socket.onmessage = ({ data }) => {
                if (typeof data !== "string" || data.length > 16384) return;
                let msg;
                try {
                    msg = JSON.parse(data);
                } catch {
                    return;
                }
                if (msg?.jsonrpc !== "2.0" || msg.error) return;
                if (
                    !subscription &&
                    msg.id === 1 &&
                    typeof msg.result === "string"
                ) {
                    subscription = msg.result;
                    return;
                }
                const number = msg.params?.result?.number;
                if (
                    !subscription ||
                    msg.method !== "eth_subscription" ||
                    msg.params?.subscription !== subscription ||
                    typeof number !== "string" ||
                    !/^0x[0-9a-f]{1,12}$/i.test(number) ||
                    Number(number) <= lastHead
                )
                    return;
                lastHead = Number(number);
                if (early && wake) {
                    early--;
                    attempts++;
                    wake();
                }
            };
        } catch {
            // A blocked socket leaves the timer in charge.
        }
    }
    signal.addEventListener("abort", stop, { once: true });
    try {
        while (!signal.aborted && attempts-- > 0) {
            const receipt = await client.check(signal);
            if (signal.aborted) return;
            if (receipt.record.status !== "pending" || !attempts)
                return receipt;
            if (!listening && receipt.step === "observation") listen();
            await new Promise<void>((resolve) => {
                const timer = setTimeout(done, 4000);
                function done() {
                    wake = undefined;
                    clearTimeout(timer);
                    resolve();
                }
                wake = done;
            });
        }
    } finally {
        signal.removeEventListener("abort", stop);
        stop();
    }
}
