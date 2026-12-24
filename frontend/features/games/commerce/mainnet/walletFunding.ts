import { withTransferLock } from "./journal";
import { relayRecipient, validRelayInput } from "./relayFunding";
import { address, CHAIN, hash, ORIGIN, OUSD, same } from "./terms";

export type FundingWallet = {
    address: string;
    chainId: number;
    name: string;
};
type Provider = {
    request(request: { method: string; params?: unknown[] }): Promise<unknown>;
    isMetaMask?: boolean;
    isPhantom?: boolean;
    isCoinbaseWallet?: boolean;
    isRabby?: boolean;
    isBraveWallet?: boolean;
    providers?: Provider[];
};
type Choice = { provider: Provider; name: string };
let selected: Choice & { address: string };
let discovery = 0;
const chainId = "0x" + CHAIN.toString(16);

// Never render an extension-supplied name, icon or URI. Use EIP-6963 to
// distinguish MetaMask from providers exposing the same legacy flag.
function choices(): Choice[] {
    if (typeof window === "undefined" || window !== window.top) return [];
    const list = new Map<Provider, string>();
    function add(p: Provider, id?: string) {
        if (typeof p?.request !== "function" || list.has(p)) return;
        const name =
            id === "io.metamask" || id === "io.metamask.flask"
                ? "MetaMask"
                : p.isPhantom
                ? "Phantom"
                : p.isCoinbaseWallet
                ? "Coinbase Wallet"
                : p.isRabby
                ? "Rabby"
                : p.isBraveWallet
                ? "Brave Wallet"
                : !id && p.isMetaMask
                ? "MetaMask"
                : "Wallet";
        list.set(p, name);
    }
    function announce(event: CustomEvent) {
        add(event.detail?.provider, event.detail?.info?.rdns);
    }
    window.addEventListener("eip6963:announceProvider", announce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    window.removeEventListener("eip6963:announceProvider", announce);
    const legacy = (window as Window & { ethereum?: Provider }).ethereum;
    if (Array.isArray(legacy?.providers))
        legacy.providers.forEach((p) => add(p));
    if (!list.size) add(legacy);
    return Array.from(list, ([provider, name]) => ({ provider, name })).sort(
        (a, b) => Number(b.name === "MetaMask") - Number(a.name === "MetaMask")
    );
}

export function fundingWalletName(): string | undefined {
    const all = choices();
    return (all.find((c) => c.provider === selected?.provider) ?? all[0])?.name;
}
function gesture() {
    if (
        window !== window.top ||
        location.origin !== ORIGIN ||
        document.hidden ||
        !navigator.userActivation?.isActive
    )
        throw Error("unavailable");
}
function cancelled(e: unknown) {
    return (e as { code?: unknown })?.code === 4001;
}
async function snapshot({
    provider,
    name,
}: Choice): Promise<FundingWallet | undefined> {
    const [accounts, chain] = await Promise.all([
        provider.request({ method: "eth_accounts" }),
        provider.request({ method: "eth_chainId" }),
    ]);
    if (
        !Array.isArray(accounts) ||
        !address(accounts[0]) ||
        typeof chain !== "string" ||
        !/^0x[\da-f]+$/i.test(chain) ||
        !Number.isSafeInteger(Number(chain)) ||
        Number(chain) <= 0
    )
        return;
    return { address: accounts[0], name, chainId: Number(chain) };
}

// A passive lookup only considers accounts the user has already exposed.
// The actual provider stays private and must still match at submission.
export async function readFundingWallet(
    connect = false
): Promise<FundingWallet | undefined> {
    if (connect) gesture();
    const id = ++discovery;
    const all = choices();
    if (connect && !all.length) throw Error("wallet");
    // Connect only to the provider named by the current picker. Never
    // cascade a declined or locked wallet into a different prompt.
    const preferred =
        all.find((c) => c.provider === selected?.provider) ?? all[0];
    for (const choice of connect ? [preferred] : all) {
        if (connect) {
            try {
                await choice.provider.request({
                    method: "eth_requestAccounts",
                });
            } catch (e) {
                throw Error(cancelled(e) ? "cancelled" : "wallet");
            }
        }
        const wallet = await snapshot(choice).catch(() => undefined);
        if (id !== discovery) return;
        if (wallet) {
            selected = { ...choice, address: wallet.address };
            return wallet;
        }
        if (connect) throw Error("wallet");
    }
}

function key(owner: string, source: string) {
    if (
        !relayRecipient(owner) ||
        !relayRecipient(source) ||
        same(owner, source)
    )
        throw Error("account");
    return (
        "oncyber:tempo:deposit:v1:" +
        owner.toLowerCase() +
        ":" +
        source.toLowerCase()
    );
}
function mark(owner: string, source: string, tx?: string) {
    const id = key(owner, source);
    try {
        const value = tx ? JSON.stringify({ tx, time: Date.now() }) : null;
        if (tx) localStorage.setItem(id, value);
        else localStorage.removeItem(id);
        if (localStorage.getItem(id) !== value) throw Error();
    } catch {
        throw Error("storage");
    }
}
function pending(
    owner: string,
    source: string
): { tx: string; time: number } | undefined {
    const id = key(owner, source);
    try {
        const raw = localStorage.getItem(id);
        if (raw === null) return;
        const row = JSON.parse(raw);
        if (
            (row?.tx !== "unknown" && !hash(row?.tx)) ||
            !Number.isSafeInteger(row.time) ||
            row.time < 1
        )
            throw Error();
        return row;
    } catch {
        throw Error("storage");
    }
}

export function walletFundingPending(
    owner: string,
    source: string
): string | undefined {
    return pending(owner, source)?.tx;
}

function bound(choice: Choice, source: string, wallet: FundingWallet) {
    if (
        selected?.provider !== choice.provider ||
        !same(selected.address, source) ||
        !choices().some((c) => c.provider === choice.provider) ||
        !same(wallet?.address, source)
    )
        throw Error("account");
    if (wallet.chainId !== CHAIN) throw Error("network");
}

// A previous hash only guards against repeats. Settlement is shown by
// observing the receiving wallet's OUSD balance, never by this journal.
async function reconcile(
    owner: string,
    source: string,
    choice: Choice,
    reviewed: boolean
) {
    const row = pending(owner, source);
    if (!row) return;
    if (row.tx === "unknown") {
        if (!reviewed) throw Error("pending");
    } else {
        if (!choice) throw Error("wallet");
        bound(choice, source, await snapshot(choice));
        const request = (method: string) =>
            choice.provider.request({ method, params: [row.tx] });
        const receipt = (await request("eth_getTransactionReceipt").catch(
            () => undefined
        )) as {
            status: string;
            transactionHash: string;
            blockHash: string;
            from: string;
            to: string;
        } | null;
        if (receipt === null && reviewed && Date.now() - row.time >= 300_000) {
            // A dropped/replaced transaction can have no receipt. Require an
            // explicit history check and absence from the mempool as well.
            if (
                (await request("eth_getTransactionByHash").catch(
                    () => undefined
                )) !== null
            )
                throw Error("pending");
        } else if (
            !receipt ||
            !hash(receipt.transactionHash) ||
            receipt.transactionHash.toLowerCase() !== row.tx.toLowerCase() ||
            !hash(receipt.blockHash) ||
            !same(receipt.from, source) ||
            !same(receipt.to, OUSD) ||
            !["0x0", "0x1"].includes(receipt.status)
        )
            throw Error("pending");
        bound(choice, source, await snapshot(choice));
    }
    if (pending(owner, source)?.tx !== row.tx) throw Error("pending");
    mark(owner, source);
}
// Never clear an interrupted prompt or dropped hash in the background.
export async function inspectWalletFunding(owner: string, source: string) {
    if (hash(walletFundingPending(owner, source)))
        await withTransferLock(owner, () =>
            reconcile(owner, source, selected, false)
        ).catch(() => {});
    return walletFundingPending(owner, source);
}

export async function acknowledgeWalletFunding(owner: string, source: string) {
    gesture();
    return withTransferLock(owner, () =>
        reconcile(owner, source, selected, true)
    );
}

// Only an explicitly reviewed inbound OUSD transfer. No wallet connection,
// allowance, arbitrary recipient, chain addition or embedded signature.
export async function requestWalletFunding(
    owner: string,
    source: string,
    amount: string,
    check: () => void,
    verify: () => Promise<void>
) {
    gesture();
    key(owner, source);
    if (!validRelayInput(amount)) throw Error("invalid");
    const [whole, fraction = ""] = amount.split(".");
    const units = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
    const choice = selected;
    if (!choice) throw Error("wallet");
    if (!same(choice.address, source)) throw Error("account");
    if (!navigator.locks?.request) throw Error("storage");
    return withTransferLock(owner, async () => {
        check();
        const wallet = await snapshot(choice).catch(() => undefined);
        if (
            !same(wallet?.address, source) ||
            selected?.provider !== choice.provider ||
            !same(selected.address, source) ||
            !choices().some((c) => c.provider === choice.provider)
        )
            throw Error("account");
        if (wallet.chainId !== CHAIN) {
            check();
            gesture();
            try {
                await choice.provider.request({
                    method: "wallet_switchEthereumChain",
                    params: [{ chainId }],
                });
            } catch (e) {
                throw Error(cancelled(e) ? "cancelled" : "network");
            }
            check();
            bound(choice, source, await snapshot(choice));
        }
        await reconcile(owner, source, choice, false);
        // Keep the ABI encoder out of the read-only wallet picker.
        const { Interface } = await import("ethers/lib/utils");
        const transfer = new Interface([
            "function transfer(address to,uint256 amount)",
            "function balanceOf(address account) view returns (uint256)",
        ]);
        await verify();
        bound(choice, source, await snapshot(choice));
        check();
        // Check the sending account's Tempo OUSD, never native gas or
        // another asset. An RPC error must not look like a zero balance.
        let balance: unknown;
        try {
            balance = await choice.provider.request({
                method: "eth_call",
                params: [
                    {
                        to: OUSD,
                        data: transfer.encodeFunctionData("balanceOf", [
                            source.toLowerCase(),
                        ]),
                    },
                    "latest",
                ],
            });
        } catch {
            throw Error("source-balance");
        }
        bound(choice, source, await snapshot(choice));
        check();
        if (typeof balance !== "string" || !/^0x[0-9a-f]{64}$/i.test(balance))
            throw Error("source-balance");
        if (BigInt(balance) < units) throw Error("source-funds");
        // A slow switch can outlive the original gesture. A fresh click
        // on the now-selected chain is safe and cannot replay this attempt.
        gesture();
        const tx = {
            from: source,
            to: OUSD,
            chainId,
            value: "0x0",
            data: transfer.encodeFunctionData("transfer", [
                owner.toLowerCase(),
                units,
            ]),
        };
        mark(owner, source, "unknown");
        let result: unknown;
        try {
            result = await choice.provider.request({
                method: "eth_sendTransaction",
                params: [tx],
            });
        } catch (e) {
            if (!cancelled(e)) throw Error("pending");
            mark(owner, source);
            throw Error("cancelled");
        }
        if (!hash(result)) throw Error("pending");
        try {
            mark(owner, source, result);
        } catch {
            // The request reached the wallet. Never offer a blind retry.
            throw Error("pending");
        }
        return result;
    });
}
