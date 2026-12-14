/** Loaded only after a visitor chooses a wallet in the host's sidebar. */
import {
    BigNumber,
    Contract,
    providers,
    utils,
    Wallet,
    type Signer,
} from "ethers";
import {
    MAX_CENTS,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import { CheckoutError } from "./checkout";

const RPC = "https://rpc.moderato.tempo.xyz";
const CHAIN = 42431;
const TOKEN = "0x20c0000000000000000000000000000000000001"; // AlphaUSD, 6 decimals
const UNITS = 10_000; // one cent
const abi = new utils.Interface([
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)",
    "function transferFromWithMemo(address,address,uint256,bytes32) returns (bool)",
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
]);

/** A successful call alone is insufficient, including a token returning false. */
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

export interface Funds {
    balance: number;
    remaining: number;
}
export interface WorldWallet {
    address: string;
    external: boolean;
    read(): Promise<Funds>;
    fund(): Promise<Funds>;
    allow(cents: number): Promise<Funds>;
    charge(id: string, request: string): Promise<void>;
    dispose(): void;
}

const changed = () =>
    new CheckoutError("Wallet or network changed. Reconnect to continue.");
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function externalWallet() {
    const { connectMetamask, getEthersProvider } = await import(
        "@dapp/connect"
    );
    const connection = await connectMetamask();
    const provider = getEthersProvider(connection);
    const chainId = utils.hexValue(CHAIN);
    if (Number(await provider.send("eth_chainId", [])) !== CHAIN) {
        try {
            await provider.send("wallet_switchEthereumChain", [{ chainId }]);
        } catch (error) {
            if (error.code !== 4902) throw error;
            await provider.send("wallet_addEthereumChain", [
                {
                    chainId,
                    chainName: "Tempo Moderato",
                    nativeCurrency: { name: "USD", symbol: "USD", decimals: 6 },
                    rpcUrls: [RPC],
                    blockExplorerUrls: ["https://explore.testnet.tempo.xyz"],
                },
            ]);
        }
    }
    return {
        provider,
        eth: connection.eth,
        address: utils.getAddress(connection.walletId),
    };
}

/**
 * One in-memory spender per account, game, release and frame visit. Only the
 * visitor can approve it. TIP-20 enforces the exact cumulative cap, the page
 * pins the payout and price. Neither key nor provider is given to the game.
 */
export async function openWorldWallet(
    shop: Storefront,
    external: boolean,
    signal: AbortSignal,
    onChanged: () => void
): Promise<WorldWallet> {
    const rpc = new providers.StaticJsonRpcProvider(
        { url: RPC, timeout: 12_000 },
        CHAIN
    );
    rpc.pollingInterval = 500;
    const token = new Contract(TOKEN, abi, rpc);
    const recipient = utils.getAddress(shop.recipient);
    if (signal.aborted) throw changed();
    const connection = external ? await externalWallet() : null;
    if (signal.aborted) throw changed();
    const owner = connection
        ? connection.provider.getSigner(connection.address)
        : Wallet.createRandom().connect(rpc);
    const address = await owner.getAddress();
    const spender = Wallet.createRandom().connect(rpc);
    let disposed = false;
    let uncertain = false;
    const assertLive = () => {
        if (signal.aborted || disposed) throw changed();
    };
    async function verify() {
        assertLive();
        if (Number(await rpc.send("eth_chainId", [])) !== CHAIN)
            throw changed();
        if (connection) {
            const [chain, accounts] = await Promise.all([
                connection.provider.send("eth_chainId", []),
                connection.provider.send("eth_accounts", []),
            ]);
            if (
                Number(chain) !== CHAIN ||
                accounts[0]?.toLowerCase() !== address.toLowerCase()
            )
                throw changed();
        }
        assertLive();
    }
    async function read() {
        await verify();
        const [balance, allowed]: BigNumber[] = await Promise.all([
            token.balanceOf(address),
            token.allowance(address, spender.address),
        ]);
        assertLive();
        return {
            balance: balance.div(UNITS).toNumber(),
            remaining: allowed.div(UNITS).toNumber(),
        };
    }
    async function faucet(to: string) {
        await verify();
        const before: BigNumber = await token.balanceOf(to);
        assertLive();
        await rpc.send("tempo_fundAddress", [to]);
        for (let i = 0; i < 24; i++) {
            assertLive();
            if ((await token.balanceOf(to)).gt(before)) return;
            await delay(500);
        }
        throw new CheckoutError(
            "Test funds haven’t arrived yet. Refresh the balance."
        );
    }
    // Legacy EVM transactions also work on Moderato. Pin chain and gas
    // price explicitly: ethers v5 assumes an ETH-denominated priority fee.
    async function send(signer: Signer, data: string) {
        const from = await signer.getAddress();
        const tx = { to: TOKEN, data, chainId: CHAIN, type: 0 };
        const [gasPrice, estimate, nonce] = await Promise.all([
            rpc.getGasPrice(),
            rpc.estimateGas({ ...tx, from }),
            rpc.getTransactionCount(from, "pending"),
        ]);
        await verify();
        const populated = {
            ...tx,
            gasPrice,
            nonce,
            gasLimit: estimate.mul(125).div(100),
        };
        // Check the lifetime again immediately before broadcasting a signed
        // order. A session may have ended during fee estimation or signing.
        const sendLocal = async (key: Wallet) => {
            const signed = await key.signTransaction(populated);
            assertLive();
            return rpc.sendTransaction(signed);
        };
        const sent =
            signer instanceof Wallet
                ? await sendLocal(signer)
                : await signer.sendTransaction(populated);
        const receipt = await rpc.waitForTransaction(sent.hash, 1, 35_000);
        if (
            receipt?.status !== 1 ||
            receipt.to?.toLowerCase() !== TOKEN ||
            receipt.from?.toLowerCase() !== from.toLowerCase()
        )
            throw new CheckoutError("Payment was not confirmed.");
        return receipt;
    }
    const dispose = () => {
        disposed = true;
        signal.removeEventListener("abort", dispose);
        for (const event of ["accountsChanged", "chainChanged", "disconnect"])
            connection?.eth.removeListener?.(event, reset);
    };
    const reset = () => {
        dispose();
        onChanged();
    };
    await verify();
    for (const event of ["accountsChanged", "chainChanged", "disconnect"])
        connection?.eth.on?.(event, reset);
    signal.addEventListener("abort", dispose, { once: true });
    return {
        address,
        external,
        read,
        dispose,
        async fund() {
            await faucet(address);
            return read();
        },
        async allow(cents) {
            if (!Number.isInteger(cents) || cents < 0 || cents > MAX_CENTS)
                throw new RangeError();
            if (cents) {
                const funds = await read();
                if (uncertain || funds.balance < cents || funds.remaining)
                    throw new CheckoutError(
                        "Check the balance and remove any previous allowance first."
                    );
                // The session pays its own transaction fees from the test faucet.
                if ((await token.balanceOf(spender.address)).isZero())
                    await faucet(spender.address);
            }
            await send(
                owner,
                token.interface.encodeFunctionData("approve", [
                    spender.address,
                    cents * UNITS,
                ])
            );
            const funds = await read();
            if (funds.remaining !== cents)
                throw new CheckoutError("Check your wallet approval.");
            return funds;
        },
        async charge(id, request) {
            if (uncertain || !Object.hasOwn(shop.products, id))
                throw new CheckoutError(
                    "Review the last payment before continuing."
                );
            const { cents } = shop.products[id];
            const data = token.interface.encodeFunctionData(
                "transferFromWithMemo",
                [address, recipient, cents * UNITS, utils.id(request)]
            );
            // Never retry an ambiguous broadcast or let another order race it.
            uncertain = true;
            const receipt = await send(spender, data);
            if (!confirmsPayment(receipt.logs, address, recipient, cents))
                throw new CheckoutError("No matching transfer found.");
            uncertain = false;
        },
    };
}
