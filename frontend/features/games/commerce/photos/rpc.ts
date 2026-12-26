// Server only. Reads a chain and hands over transactions that are signed
// already. Several addresses can serve one chain: a call goes to the next one
// when the first doesn't answer.
export type Rpc = {
    call(method: string, params?: unknown[]): Promise<any>;
    /** Gives the same signed bytes to every address. True when one took them. */
    broadcast(raw: string): Promise<boolean>;
};

/** The chain answered, and the answer is no. Asking elsewhere won't help. */
export class Reverted extends Error {}

const https = (url: string) =>
    /^https:\/\/[^/?#@\s]+(?:[/?][^#\s]*)?$/.test(url);
// Handing over the same bytes twice is not a failure.
const known =
    /already known|already imported|known transaction|already exists|nonce too low/i;

export function rpc(
    urls: readonly (string | undefined)[],
    chain: number,
    timeout = 5000
): Rpc {
    const list = [...new Set(urls)].filter((url) => url && https(url));
    async function ask(url: string, method: string, params: unknown[]) {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(timeout),
        });
        const reply = await response.json();
        if (reply?.error) {
            const { code, message } = reply.error;
            const text = String(message ?? "");
            if (code === 3 || /revert/i.test(text)) throw new Reverted(text);
            throw Error(text || "network");
        }
        if (!response.ok || !Object.hasOwn(reply ?? {}, "result"))
            throw Error("network");
        return reply.result;
    }
    // A setting that names another network must never be read as this one.
    const checked = new Map<string, Promise<void>>();
    function onChain(url: string) {
        const check =
            checked.get(url) ??
            ask(url, "eth_chainId", []).then((id) => {
                if (Number(id) !== chain) throw Error("wrong network");
            });
        checked.set(url, check);
        check.catch(() => checked.delete(url));
        return check;
    }
    return {
        async call(method, params = []) {
            let last: unknown = Error("network");
            for (const url of list) {
                try {
                    await onChain(url);
                    return await ask(url, method, params);
                } catch (error) {
                    if (error instanceof Reverted) throw error;
                    last = error;
                }
            }
            throw last;
        },
        async broadcast(raw) {
            const sent = await Promise.all(
                list.map(async (url) => {
                    try {
                        await onChain(url);
                        await ask(url, "eth_sendRawTransaction", [raw]);
                        return true;
                    } catch (error) {
                        return known.test(error?.message);
                    }
                })
            );
            return sent.includes(true);
        },
    };
}
