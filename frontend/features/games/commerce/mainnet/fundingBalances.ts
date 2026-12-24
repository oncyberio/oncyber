import { nodeEnv } from "@env";
import { solanaId } from "./fundingAssets";
import { relayRecipient, relaySources } from "./relayFunding";
import { withScreenDeadline } from "./screen";
import { solanaOwner } from "./solanaOwner";
import { CHAIN, OUSD } from "./terms";

// Stable balances are OUSD on Tempo and native USDC elsewhere, in millionths.
// Native balances are wei or lamports. A missing value is never a known zero.
type Balance = Readonly<{ stable?: bigint; native?: bigint }>;
export type FundingBalances = Readonly<Record<number, Balance>>;

const mainnetGenesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
// Keep configured app RPCs. Several unconfigured defaults reject browser
// batches, so use PublicNode (also the app default for Ethereum) there.
const endpoints: Record<number, string> = {
    [CHAIN]: "https://rpc.tempo.xyz",
    [solanaId]:
        nodeEnv.SOLANA_NETWORK === "https://api.mainnet-beta.solana.com"
            ? "https://solana-rpc.publicnode.com"
            : nodeEnv.SOLANA_NETWORK,
    1: nodeEnv.ETH_RPC,
    8453:
        nodeEnv.BASE_RPC === "https://mainnet.base.org"
            ? "https://base-rpc.publicnode.com"
            : nodeEnv.BASE_RPC,
    137:
        nodeEnv.POLYGON_RPC === "https://polygon-rpc.com"
            ? "https://polygon-bor-rpc.publicnode.com"
            : nodeEnv.POLYGON_RPC,
    42161: "https://arbitrum-one-rpc.publicnode.com",
    10: "https://mainnet.optimism.io",
    43114: "https://api.avax.network/ext/bc/C/rpc",
};

// Only the wallet's canonical USDC account can be assumed spendable by
// a hosted transfer. A mint-wide search also counts unrelated SPL accounts.
async function solanaCalls(owner: string, mint: string) {
    const { PublicKey } = await import("@solana/web3.js");
    const [associated] = PublicKey.findProgramAddressSync(
        [owner, tokenProgram, mint].map((key) => new PublicKey(key).toBytes()),
        new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
    );
    const confirmed = { commitment: "confirmed" };
    return [
        { method: "getGenesisHash", params: [] },
        {
            method: "getAccountInfo",
            params: [
                associated.toBase58(),
                { ...confirmed, encoding: "jsonParsed" },
            ],
        },
        { method: "getBalance", params: [owner, confirmed] },
    ];
}

function spendableUsdc(account, owner: string, mint: string) {
    if (account === null) return 0n;
    const data = account?.data;
    const { type: accountType, info } = data?.parsed ?? {};
    const amount = info?.tokenAmount?.amount;
    if (
        account?.owner !== tokenProgram ||
        data?.program !== "spl-token" ||
        accountType !== "account" ||
        info?.owner !== owner ||
        info?.mint !== mint ||
        info.tokenAmount?.decimals !== 6 ||
        typeof amount !== "string" ||
        !/^(0|[1-9]\d{0,19})$/.test(amount) ||
        BigInt(amount) > 0xffffffffffffffffn
    )
        return;
    if (info.state === "frozen") return 0n;
    if (info.state === "initialized") return BigInt(amount);
}

function evmCalls(id: number, token: string, owner: string) {
    // ERC-20 balanceOf(address), no signer or wallet RPC required.
    const data = "0x70a08231" + owner.slice(2).toLowerCase().padStart(64, "0");
    const batch: { method: string; params: unknown[] }[] = [
        { method: "eth_chainId", params: [] },
        { method: "eth_call", params: [{ to: token, data }, "latest"] },
    ];
    if (id !== CHAIN)
        batch.push({ method: "eth_getBalance", params: [owner, "latest"] });
    return batch;
}

async function readChain(
    id: number,
    token: string,
    owner: string,
    signal: AbortSignal
): Promise<Balance | undefined> {
    const url = endpoints[id];
    if (!url?.startsWith("https://")) return;
    const batch =
        id === solanaId
            ? await solanaCalls(owner, token)
            : evmCalls(id, token, owner);
    if (signal.aborted) return;
    const response = await fetch(url, {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
            batch.map((call, id) => ({ jsonrpc: "2.0", id, ...call }))
        ),
    });
    if (!response.ok) return;
    const replies = await response.json();
    if (!Array.isArray(replies) || replies.length > batch.length) return;
    // JSON-RPC batches can arrive in any order. Reject ambiguous ids.
    const seen = new Set<number>();
    const results = [];
    for (const reply of replies) {
        if (
            reply?.jsonrpc !== "2.0" ||
            !Number.isInteger(reply.id) ||
            reply.id < 0 ||
            reply.id >= batch.length ||
            seen.has(reply.id)
        )
            return;
        seen.add(reply.id);
        if (!reply.error) results[reply.id] = reply.result;
    }
    const [network, stable, native] = results;
    if (id === solanaId) {
        if (network !== mainnetGenesis) return;
        const lamports = native?.value;
        return {
            stable: spendableUsdc(stable?.value, owner, token),
            native:
                Number.isSafeInteger(lamports) && lamports >= 0
                    ? BigInt(lamports)
                    : undefined,
        };
    }
    if (network !== "0x" + id.toString(16)) return;
    return {
        stable:
            typeof stable === "string" && /^0x[0-9a-f]{64}$/i.test(stable)
                ? BigInt(stable)
                : undefined,
        native:
            typeof native === "string" &&
            /^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(native)
                ? BigInt(native)
                : undefined,
    };
}

// One read-only batch per applicable chain. Only call while the player is
// choosing a funding source, with accounts already connected to the host.
// Suggestions are informational. The sending wallet still verifies the debit.
export async function readFundingBalances(
    { evm, solana: key }: { evm?: string; solana?: string },
    signal: AbortSignal,
    onUpdate?: (balances: FundingBalances) => void
): Promise<FundingBalances> {
    const queue = [{ id: CHAIN, token: OUSD }, ...relaySources].filter(
        ({ id }) => (id === solanaId ? solanaOwner(key) : relayRecipient(evm))
    );
    let balances: FundingBalances = {};
    async function worker() {
        while (!signal.aborted && queue.length) {
            const { id, token } = queue.shift();
            const owner = id === solanaId ? key : evm;
            const value = await withScreenDeadline(
                1950,
                (request) => readChain(id, token, owner, request),
                signal
            ).catch(() => undefined);
            if (signal.aborted) return;
            if (value?.stable == null && value?.native == null) continue;
            balances = { ...balances, [id]: value };
            onUpdate?.(balances);
        }
    }
    await Promise.all(
        Array.from({ length: Math.min(4, queue.length) }, worker)
    );
    return balances;
}
