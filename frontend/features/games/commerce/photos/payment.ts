// Server only. Looks on Tempo for the payment of an order. The order's number
// travels with the payment, so it can be found without anybody saying which
// transaction it was.
import { utils } from "ethers";
import { OUSD, PHOTO_PRICE, RECIPIENT, hash, same } from "../mainnet/terms";
import type { Rpc } from "./rpc";

export type Paid = { from: string; transaction: string };
/** What the page signed and was about to send. */
export type Sending = { transaction: string; expires: number };
type Log = {
    address: string;
    topics: string[];
    data: string;
    transactionHash: string;
};

const transfer = utils.id("TransferWithMemo(address,address,uint256,bytes32)");
const word = (value: string) =>
    "0x" + value.slice(2).toLowerCase().padStart(64, "0");
const quantity = (value: number) => "0x" + value.toString(16);
// A payment is signed within minutes of its order, and the network makes
// about two blocks a second. One question covers well over an hour.
const window = 9_999;

/** The payment of this order among what a transaction did, if it is there. */
export function paymentOf(order: string, logs: readonly Log[]): Paid {
    const found = (logs ?? []).find(
        (log) =>
            same(log?.address, OUSD) &&
            Array.isArray(log.topics) &&
            log.topics.length === 4 &&
            log.topics[0].toLowerCase() === transfer &&
            log.topics[2].toLowerCase() === word(RECIPIENT) &&
            log.topics[3].toLowerCase() === order.toLowerCase() &&
            /^0x[0-9a-f]{64}$/i.test(log.data) &&
            BigInt(log.data) >= PHOTO_PRICE &&
            hash(log.transactionHash)
    );
    if (!found) return;
    return {
        from: utils.getAddress("0x" + found.topics[1].slice(26)),
        transaction: found.transactionHash.toLowerCase(),
    };
}

export function payments(tempo: Rpc) {
    const block = async () => Number(await tempo.call("eth_blockNumber"));
    return {
        /** The block an order is made in. Its payment can only come later. */
        block,
        /** By the transaction the page named. Null: there, and no payment. */
        async sent(order: string, { transaction }: Sending) {
            const receipt = await tempo.call("eth_getTransactionReceipt", [
                transaction,
            ]);
            if (!receipt?.blockNumber) return;
            return (
                (receipt.status === "0x1" && paymentOf(order, receipt.logs)) ||
                null
            );
        },
        /** By the order's number alone. */
        async search(order: string, from: number) {
            const latest = await block();
            if (latest < from) return;
            return paymentOf(
                order,
                await tempo.call("eth_getLogs", [
                    {
                        address: OUSD,
                        topics: [transfer, null, word(RECIPIENT), order],
                        fromBlock: quantity(from),
                        toBlock: quantity(Math.min(latest, from + window)),
                    },
                ])
            );
        },
        /** Whether the network still takes what was signed until then. */
        async over(expires: number) {
            const now = await tempo.call("eth_getBlockByNumber", [
                "latest",
                false,
            ]);
            return Number(now?.timestamp) > expires;
        },
    };
}
export type Payments = ReturnType<typeof payments>;
