// Server only. Sends the minter's transactions, one hand at a time.
//
// Ethereum takes a wallet's transactions strictly by number, and two servers
// that pick the same number would lose one of them. So whoever sends holds
// the desk for a moment, and writes down the signed bytes before anyone else
// can see them. A server that dies half way leaves a note that the next one
// finishes, instead of a hole that everything after it waits for.
import { utils, type Wallet } from "ethers";
import { highest, type Ethereum, type Fees, type Job } from "./ethereum";

export type Sent = {
    /** The minter's own count of its transactions. */
    nonce: number;
    /** The order this photo is for, or the collection itself. */
    purpose: string;
    /** Signed. Whoever has it can only send exactly this. */
    raw: string;
    /** Wei for a unit of gas: the most it may cost, and the tip in it. */
    max: string;
    tip: string;
    /** When it was signed, in milliseconds. */
    at: number;
};
export type DeskStore = {
    /** Undefined while somebody else is at the desk. */
    sit(): Promise<
        | {
              /** Sent and not yet in a block, in order of their number. */
              out: Sent[];
              /** Fails once the desk has gone to somebody else. */
              write(out: Sent[]): Promise<void>;
              leave(): Promise<void>;
          }
        | undefined
    >;
};

export const COLLECTION = "collection";
/** Waited this long, a transaction is offered again, for more if need be. */
export const PATIENCE = 45_000;

const quantity = (value: bigint) => utils.hexValue("0x" + value.toString(16));
// Nodes take another transaction for the same number from a tenth more.
const more = (value: bigint) => (value * 9n) / 8n + 1n;
const larger = (a: bigint, b: bigint) => (a > b ? a : b);

export function mintingDesk(
    chain: Ethereum,
    wallet: Wallet,
    store: DeskStore,
    now: () => number = Date.now
) {
    async function sign(
        nonce: number,
        job: Pick<Job, "to" | "data" | "gas">,
        max: bigint,
        tip: bigint
    ) {
        return wallet.signTransaction({
            type: 2,
            chainId: 1,
            nonce,
            to: job.to,
            data: job.data,
            value: 0,
            gasLimit: quantity(job.gas),
            maxFeePerGas: quantity(max),
            maxPriorityFeePerGas: quantity(tip),
        });
    }

    // The same transaction again, for what the network asks now. It keeps
    // its number, so only one of the two can ever be in a block.
    async function renew(sent: Sent, fees: Fees): Promise<Sent> {
        const max = larger(highest(fees), more(BigInt(sent.max)));
        const tip = larger(fees.tip, more(BigInt(sent.tip)));
        const { nonce, to, data, gasLimit } = utils.parseTransaction(sent.raw);
        const job = { to, data, gas: gasLimit.toBigInt() };
        return {
            ...sent,
            raw: await sign(nonce, job, larger(max, tip), tip),
            max: String(larger(max, tip)),
            tip: String(tip),
            at: now(),
        };
    }

    /**
     * Sends what isn't out yet, and looks after what is. `job` is only asked
     * for when nothing for this purpose is on its way. False: somebody else
     * is at the desk, so ask again in a moment.
     */
    async function send(purpose: string, job: () => Promise<Job | undefined>) {
        const desk = await store.sit();
        if (!desk) return false;
        try {
            const [count, fees] = await Promise.all([
                chain.count(wallet.address),
                chain.fees(),
            ]);
            // Whatever has a lower number is in a block, or can't be any more.
            let out = desk.out.filter((sent) => sent.nonce >= count);
            // Notes that don't add up can't be sent. Every order still says
            // whether it has its photo, so nothing is lost by starting over.
            if (out.some((sent, i) => sent.nonce !== count + i)) out = [];
            const again: string[] = [];
            out = await Promise.all(
                out.map(async (sent) => {
                    if (now() - sent.at < PATIENCE) return sent;
                    // The bytes may simply have been dropped. Ask for more
                    // only when what they offer no longer covers the price.
                    const next =
                        BigInt(sent.max) < highest(fees)
                            ? await renew(sent, fees)
                            : { ...sent, at: now() };
                    again.push(next.raw);
                    return next;
                })
            );
            if (!out.some((sent) => sent.purpose === purpose)) {
                const todo = await job();
                if (todo) {
                    await chain.rehearse(wallet.address, todo);
                    const nonce = count + out.length;
                    const max = highest(fees);
                    const raw = await sign(nonce, todo, max, fees.tip);
                    out.push({
                        nonce,
                        purpose,
                        raw,
                        max: String(max),
                        tip: String(fees.tip),
                        at: now(),
                    });
                    again.push(raw);
                }
            }
            await desk.write(out);
            // From here on it can be sent by anybody who reads the notes.
            for (const raw of again) await chain.broadcast(raw);
            return true;
        } finally {
            await desk.leave().catch(() => {});
        }
    }

    return { minter: wallet.address, send };
}
export type MintingDesk = ReturnType<typeof mintingDesk>;
