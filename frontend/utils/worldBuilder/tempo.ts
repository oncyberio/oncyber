// Server-side receipt checks. Keep the OUSD event for earlier orders.
// The wallet's response is a hint for locating a transaction, never proof.
import { utils } from "ethers";
import {
    CHAIN,
    OUSD,
    BASE_ID,
    BASE_USDC,
    type CreditOrder,
} from "@features/world-builder/credits";

const abi = new utils.Interface([
    "event Transfer(address indexed from, address indexed to, uint256 amount)",
    "event TransferWithMemo(address indexed from, address indexed to, uint256 amount, bytes32 indexed memo)",
]);
const hash32 = (value: unknown): value is string =>
    typeof value === "string" &&
    /^0x[0-9a-f]{64}$/i.test(value) &&
    !/^0x0{64}$/i.test(value);
const same = (raw: unknown, expected: string) =>
    typeof raw === "string" && raw.toLowerCase() === expected.toLowerCase();

function blockNumber(raw: unknown) {
    if (
        typeof raw !== "string" ||
        !/^0x[0-9a-f]+$/i.test(raw) ||
        !Number.isSafeInteger(Number(raw)) ||
        Number(raw) < 1
    )
        throw Error("Invalid block.");
    return Number(raw);
}

function reader(base: boolean) {
    const contract = base ? BASE_USDC : OUSD;
    const chain = base ? BASE_ID : CHAIN;
    async function rpc(method: string, params: unknown[], signal: AbortSignal) {
        const response = await fetch(
            base ? "https://mainnet.base.org" : "https://rpc.tempo.xyz",
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
                signal,
                redirect: "error",
                cache: "no-store",
            }
        );
        if (!response.ok) throw Error("Receipt service unavailable.");
        const body = await response.json();
        if (
            body?.jsonrpc !== "2.0" ||
            body.id !== 1 ||
            body.error ||
            !("result" in body)
        )
            throw Error("Invalid receipt service response.");
        return body.result;
    }

    async function checkNetwork(signal: AbortSignal) {
        if (blockNumber(await rpc("eth_chainId", [], signal)) !== chain)
            throw Error("Unexpected network.");
    }

    async function finalizedBlock(signal: AbortSignal) {
        const head = await rpc(
            "eth_getBlockByNumber",
            ["finalized", false],
            signal
        );
        if (!hash32(head?.hash) || !Array.isArray(head.transactions))
            throw Error("Invalid finalized block.");
        return { ...head, height: blockNumber(head.number) };
    }

    /** Called before issuing a new order. An unavailable node cannot open one. */
    async function headBlock(): Promise<number> {
        const signal = AbortSignal.timeout(8000);
        try {
            await checkNetwork(signal);
            // Confirm support for finality before asking anyone to pay.
            const [latest] = await Promise.all([
                rpc("eth_blockNumber", [], signal),
                finalizedBlock(signal),
            ]);
            return blockNumber(latest);
        } catch {
            throw Error(
                "Could not check the payment network. Try again later."
            );
        }
    }

    type Event = { topics: string[]; data: string };
    type Log = {
        topics: string[];
        data: string;
        removed: boolean;
        address: string;
        blockHash: string;
        blockNumber: string;
        transactionHash: string;
    };

    function matches(log: Log, event: Event) {
        return (
            log?.removed === false &&
            same(log.address, contract) &&
            Array.isArray(log.topics) &&
            log.topics.length === event.topics.length &&
            event.topics.every((topic, i) => same(log.topics[i], topic)) &&
            same(log.data, event.data)
        );
    }

    // Check bounded windows near issuance and near the tip. Older payments
    // outside those windows can still be recovered by their transaction hash.
    async function recover(
        start: number,
        tip: number,
        event: Event,
        signal: AbortSignal
    ) {
        const end = Math.min(tip, start + 5000);
        const windows = [[start + 1, end]];
        if (end < tip) windows.push([Math.max(end + 1, tip - 4999), tip]);
        for (const [from, to] of windows) {
            const logs = await rpc(
                "eth_getLogs",
                [
                    {
                        address: contract,
                        topics: event.topics,
                        fromBlock: utils.hexValue(from),
                        toBlock: utils.hexValue(to),
                    },
                ],
                signal
            );
            if (!Array.isArray(logs)) throw Error("Invalid logs.");
            const candidate = logs.find(
                (log) =>
                    matches(log, event) &&
                    hash32(log.transactionHash) &&
                    blockNumber(log.blockNumber) >= from &&
                    blockNumber(log.blockNumber) <= to
            );
            if (candidate) return candidate.transactionHash;
        }
    }

    type Result =
        | { status: "paid"; hash: string; block: number }
        | { status: "pending" | "failed" };

    async function verify(order: CreditOrder, hash?: string): Promise<Result> {
        const pending = { status: "pending" } as const;
        const failed = { status: "failed" } as const;
        if (
            (hash !== undefined && !hash32(hash)) ||
            !hash32(order.memo) ||
            !Number.isSafeInteger(order.startBlock) ||
            order.startBlock < 1 ||
            !Number.isSafeInteger(order.cents * 10000) ||
            !Number.isSafeInteger(order.cents) ||
            order.cents <= 0 ||
            !Number.isSafeInteger(order.creditMicros) ||
            !Number.isSafeInteger(order.feeMicros) ||
            order.creditMicros <= 0 ||
            order.feeMicros < 0 ||
            order.feeMicros + order.creditMicros !== order.cents * 10000 ||
            ![order.payer, order.recipient].every(
                (a) => utils.isAddress(a) && !/^0x0{40}$/i.test(a)
            ) ||
            same(order.payer, order.recipient)
        )
            return failed;

        const signal = AbortSignal.timeout(10000);
        try {
            if (
                base &&
                (order.feeMicros !== 0 ||
                    order.cents < 100 ||
                    order.cents > 2500)
            )
                return failed;
            const event = base
                ? abi.encodeEventLog(abi.getEvent("Transfer"), [
                      order.payer,
                      order.recipient,
                      order.creditMicros,
                  ])
                : abi.encodeEventLog(abi.getEvent("TransferWithMemo"), [
                      order.payer,
                      order.recipient,
                      order.cents * 10000,
                      order.memo,
                  ]);
            await checkNetwork(signal);
            const head = await finalizedBlock(signal);
            const tip = head.height;
            if (tip <= order.startBlock) return pending;
            const tx =
                hash ?? (await recover(order.startBlock, tip, event, signal));
            if (!hash32(tx)) return pending;
            const receipt = await rpc(
                "eth_getTransactionReceipt",
                [tx],
                signal
            );
            if (!receipt || !hash32(receipt.blockHash)) return pending;
            const block = blockNumber(receipt.blockNumber);
            if (block > tip) return pending;
            if (block <= order.startBlock || !same(receipt.transactionHash, tx))
                return failed;
            const canonical =
                block === tip
                    ? head
                    : await rpc(
                          "eth_getBlockByNumber",
                          [utils.hexValue(block), false],
                          signal
                      );
            if (
                blockNumber(canonical?.number) !== block ||
                !same(canonical.hash, receipt.blockHash) ||
                !Array.isArray(canonical.transactions) ||
                !canonical.transactions.some((h: unknown) => same(h, tx))
            )
                return pending;
            if (receipt.status !== "0x1" || !Array.isArray(receipt.logs))
                return failed;

            if (
                base &&
                (!same(receipt.from, order.payer) ||
                    !same(receipt.to, contract))
            )
                return failed;
            // Sponsored payments may batch a swap. The token's event determines
            // who paid and how much, independent of the outer transaction.
            const transfers = receipt.logs.filter(
                (log: Log) =>
                    same(log?.address, contract) &&
                    same(log.topics?.[0], event.topics[0]) &&
                    (base || same(log.topics?.[3], order.memo))
            );
            const [payment] = transfers;
            if (
                transfers.length !== 1 ||
                !matches(payment, event) ||
                !same(payment.transactionHash, tx) ||
                !same(payment.blockHash, receipt.blockHash) ||
                !same(payment.blockNumber, receipt.blockNumber)
            )
                return failed;
            return { status: "paid", hash: tx.toLowerCase(), block };
        } catch {
            // A transient RPC failure never authorizes credit or another payment.
            return pending;
        }
    }

    return { headBlock, verify };
}
const baseReader = reader(true),
    tempoReader = reader(false);
export const tempoBlock = tempoReader.headBlock;
export const verifyTempo = tempoReader.verify;
export function paymentBlock(rail: CreditOrder["rail"]) {
    if (rail !== "base-usdc")
        throw Error("Only Base is enabled for new orders.");
    return baseReader.headBlock();
}
export function verifyCredit(order: CreditOrder, hash?: string) {
    if (order.rail === "base-usdc") return baseReader.verify(order, hash);
    if (order.rail !== undefined) throw Error("Unknown network.");
    return verifyTempo(order, hash);
}
