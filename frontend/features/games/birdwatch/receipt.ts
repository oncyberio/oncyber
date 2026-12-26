import type { BirdSession, Receipt } from "./session";

// Every few seconds while somebody is waiting, then now and then for a
// while. A conversion or a busy Ethereum can take its time.
const often = 4000;
const seldom = 20_000;
const quickLooks = 45;
const looks = 105;
// New blocks that may bring a look forward. Two minutes' worth.
const earlyLooks = 12;

const away = () => typeof document !== "undefined" && document.hidden;

// Follows one payment to its receipt, however long that takes and however
// often a look fails on the way. `seen` gets every receipt it reads. Returns
// the last one: settled, or still pending when it stops looking.
//
// Public heads are wake-ups only. No addresses, transactions or wallet
// credentials go to this socket. The session verifies every receipt over HTTP.
export async function readReceipt(
    client: Pick<BirdSession, "check">,
    signal: AbortSignal,
    from: Receipt,
    seen?: (receipt: Receipt) => void
): Promise<Receipt | undefined> {
    let receipt = from;
    let socket: WebSocket;
    let listening = false;
    let subscription: string;
    let lastHead = 0;
    let wake: (() => void) | undefined;
    let early = earlyLooks;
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
                    wake();
                }
            };
        } catch {
            // A blocked socket leaves the timer in charge.
        }
    }
    // Resolves on the timer, a new block, the page coming back or an abort.
    // A page nobody is looking at waits until somebody does.
    function pause(ms: number) {
        return new Promise<void>((resolve) => {
            let due = false;
            const timer = setTimeout(() => {
                due = true;
                if (!away()) done();
            }, ms);
            const back = () => {
                if (due && !away()) done();
            };
            function done() {
                wake = undefined;
                clearTimeout(timer);
                if (typeof document !== "undefined")
                    document.removeEventListener("visibilitychange", back);
                resolve();
            }
            if (typeof document !== "undefined")
                document.addEventListener("visibilitychange", back);
            wake = () => {
                if (signal.aborted || !away()) done();
            };
        });
    }
    signal.addEventListener("abort", stop, { once: true });
    try {
        for (let look = 1; !signal.aborted; look++) {
            try {
                receipt = await client.check(signal, receipt);
                if (signal.aborted) return;
                seen?.(receipt);
            } catch (error) {
                if (signal.aborted) return;
                // Nothing more will be learnt here. Anything else is a look
                // that didn't get through, which the next one makes up for.
                if (["inactive", "settled"].includes(error?.message))
                    return receipt;
            }
            if (receipt.record.status !== "pending" || look === looks)
                return receipt;
            if (!listening && receipt.step === "observation") listen();
            await pause(look < quickLooks ? often : seldom);
        }
    } finally {
        signal.removeEventListener("abort", stop);
        stop();
    }
}
