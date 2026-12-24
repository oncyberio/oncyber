// Only the trusted host imports the sending function. The server imports
// verification from the same module, without any wallet provider or UI.
import { Contract, providers, utils } from "ethers";
import { CHAIN, TOKEN, type EmbeddedPayer } from "../privyFunding";

const UNITS = 10_000;
const abi = new utils.Interface([
    "function balanceOf(address) view returns (uint256)",
    "function transferWithMemo(address,uint256,bytes32)",
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
]);

/** Shared with ordinary purchases. A successful call alone is insufficient. */
export function confirmsPayment(
    logs: readonly Pick<providers.Log, "address" | "topics" | "data">[],
    owner: string,
    recipient: string,
    cents: number
) {
    return logs.some((log) => {
        if (
            log.address.toLowerCase() !== TOKEN ||
            log.topics[0] !== abi.getEventTopic("Transfer")
        )
            return false;
        const { from, to, amount } = abi.parseLog(log).args;
        return from === owner && to === recipient && amount.eq(cents * UNITS);
    });
}

function address(raw: string) {
    if (
        typeof raw !== "string" ||
        !/^0x[\da-f]{40}$/i.test(raw) ||
        /^0x0{40}$/i.test(raw) ||
        raw.toLowerCase() === TOKEN
    )
        throw Error("Invalid game wallet.");
    return utils.getAddress(raw);
}

function tip(sender: string, recipient: string, cents: number, id: string) {
    const from = address(sender);
    const to = address(recipient);
    if (
        from === to ||
        !Number.isInteger(cents) ||
        cents < 1 ||
        cents > 100 ||
        typeof id !== "string" ||
        !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(
            id
        )
    )
        throw Error("Invalid test transfer.");
    // A store receipt for the same amount cannot be claimed as a tip.
    const memo = utils.id("oncyber:game-tip:v1:" + id);
    const data = abi.encodeFunctionData("transferWithMemo", [
        to,
        cents * UNITS,
        memo,
    ]);
    return { from, to, cents, data };
}

async function network() {
    const rpc = new providers.StaticJsonRpcProvider(
        {
            url: "https://rpc.moderato.tempo.xyz",
            timeout: 12_000,
            throttleLimit: 1,
            throttleCallback: async () => false,
        },
        CHAIN
    );
    if (Number(await rpc.send("eth_chainId", [])) !== CHAIN)
        throw Error("Tempo test network unavailable.");
    return rpc;
}

export async function readTestBalance(owner: string): Promise<number> {
    const from = address(owner);
    const token = new Contract(TOKEN, abi, await network());
    return (await token.balanceOf(from)).div(UNITS).toNumber();
}

export async function verifyTestTip(
    hash: string,
    sender: string,
    recipient: string,
    cents: number,
    id: string
): Promise<boolean> {
    try {
        if (!utils.isHexString(hash, 32)) return false;
        const expected = tip(sender, recipient, cents, id);
        const rpc = await network();
        // A single bounded read of each on the server. A pending or unavailable
        // receipt is never treated as a transfer, and never resubmitted here.
        const [tx, receipt] = await Promise.all([
            rpc.send("eth_getTransactionByHash", [hash]),
            rpc.send("eth_getTransactionReceipt", [hash]),
        ]);
        // Native Tempo envelopes can batch calls and delegate authority.
        // If present, their call list must also describe just this tip.
        if (tx?.keyAuthorization != null || tx?.authorizationList?.length)
            return false;
        if (tx?.calls != null) {
            if (!Array.isArray(tx.calls) || tx.calls.length !== 1) return false;
            const [call] = tx.calls;
            if (
                call.to?.toLowerCase() !== TOKEN ||
                call.data?.toLowerCase() !== expected.data ||
                (call.value != null && call.value !== "0x0")
            )
                return false;
        }
        return (
            !!tx &&
            !!receipt &&
            tx.hash?.toLowerCase() === hash.toLowerCase() &&
            receipt.transactionHash?.toLowerCase() === hash.toLowerCase() &&
            utils.isHexString(tx.blockHash, 32) &&
            receipt.blockHash === tx.blockHash &&
            Number(tx.chainId) === CHAIN &&
            tx.value === "0x0" &&
            receipt.status === "0x1" &&
            tx.to?.toLowerCase() === TOKEN &&
            receipt.to?.toLowerCase() === TOKEN &&
            address(tx.from) === expected.from &&
            address(receipt.from) === expected.from &&
            tx.input?.toLowerCase() === expected.data &&
            Array.isArray(receipt.logs) &&
            !receipt.logs.some((log: providers.Log) => log.removed) &&
            confirmsPayment(receipt.logs, expected.from, expected.to, cents)
        );
    } catch {
        return false;
    }
}

// The API atomically reserves a ticket before releasing it to this host.
// Also reject a second click in this page, including after a lost response.
const dispatched = new Set<string>();

export async function transferTestTip(
    payer: EmbeddedPayer,
    recipient: string,
    cents: number,
    id: string,
    signal: AbortSignal
): Promise<string> {
    if (
        !payer ||
        typeof payer.dispose !== "function" ||
        typeof payer.send !== "function" ||
        ("external" in payer && payer.external)
    )
        throw Error("Use your Privy game wallet.");
    const expected = tip(payer.address, recipient, cents, id);
    if (signal.aborted || dispatched.has(id))
        throw Error("Transfer unavailable.");
    if ((await readTestBalance(expected.from)) < cents)
        throw Error("Insufficient test funds.");
    if (
        signal.aborted ||
        dispatched.has(id) ||
        address(payer.address) !== expected.from
    )
        throw Error("Transfer unavailable.");
    dispatched.add(id);
    try {
        // The Privy adapter re-verifies the selected embedded signer, account
        // and cancellation signal immediately before this one token transfer.
        const hash = await payer.send(expected.data, signal);
        if (!utils.isHexString(hash, 32)) throw Error();
        const rpc = await network();
        rpc.pollingInterval = 500;
        await rpc.waitForTransaction(hash, 1, 60_000);
        if (await verifyTestTip(hash, expected.from, expected.to, cents, id))
            return hash;
    } catch {
        // The hash may already be in flight. Never request a second signature.
    }
    throw Error("Test transfer unconfirmed. Check your game wallet.");
}
