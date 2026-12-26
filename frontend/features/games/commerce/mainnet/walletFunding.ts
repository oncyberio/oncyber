import { withTransferLock } from "./journal";
import { relayRecipient, validRelayInput } from "./relayFunding";
import { address, CHAIN, hash, ORIGIN, OUSD, same } from "./terms";
import {
    activeChoice,
    choices,
    ethereumLogin,
    fundingLoginAddress,
    loginProviderId,
    type Choice,
    type FundingPreference,
} from "./fundingProviders";

export {
    fundingLoginAddress,
    solanaFundingWallet,
    solanaFundingWallets,
    watchFundingWallets,
    type FundingPreference,
} from "./fundingProviders";
export type FundingWallet = {
    address: string;
    chainId: number;
    name: string;
    providerId?: string;
};
type Identified = FundingWallet & { providerId: string };
type Bound = Choice & { address: string };
let selected: Bound;
let previous: Bound;
let discovery = 0;
const chainId = "0x" + CHAIN.toString(16);

// Distinguish a locked extension (connectable) from an exposed account
// that cannot fund this destination. This hint never authorizes a send.
const observed = new WeakMap<Choice["provider"], string>();
function eligible(source: string, pref: FundingPreference) {
    return relayRecipient(source) && !same(source, pref.destination);
}
function promptChoice(pref: FundingPreference) {
    const all = choices(pref).filter((c) => {
        const source = observed.get(c.provider);
        return !source || eligible(source, pref);
    });
    if (pref.providerId)
        return all.find((c) => c.providerId === pref.providerId);
    const login = fundingLoginAddress(pref);
    const connection = ethereumLogin(pref);
    if (connection && same(connection.walletId, login)) {
        return all.find((c) => c.provider === connection.eth);
    }
    const recent = all.find(
        (c) =>
            c.provider === previous?.provider &&
            (!login || same(previous.address, login))
    );
    if (recent) return recent;
    if (!login) return all[0];
    // No account match is known yet. Avoid suggesting an unrelated
    // extension for an authenticated wallet, especially on Solana.
    if (address(login) && all.length === 1) return all[0];
}

export function fundingWalletName(
    pref: FundingPreference = {}
): string | undefined {
    return promptChoice(pref)?.name;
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

// Match the connected provider before sibling extensions exposing the same
// address. A manual choice is an exact match, never a fallback suggestion.
export function preferredFundingWallet<T extends FundingWallet>(
    wallets: readonly T[],
    pref: FundingPreference = {}
): T | undefined {
    if (pref.providerId)
        return wallets.find(
            (w) =>
                w.providerId === pref.providerId &&
                (!pref.sourceAddress || same(pref.sourceAddress, w.address))
        );
    const login = fundingLoginAddress(pref);
    if (login) {
        const matches = wallets.filter((w) => same(login, w.address));
        if (matches.length <= 1) return matches[0];
        // Restoring an address alone cannot distinguish two extensions
        // exposing the same account. Require a choice without a connector.
        const id = loginProviderId(pref);
        return id ? matches.find((w) => w.providerId === id) : undefined;
    }
    if (pref.destination && wallets.length > 1) return;
    return wallets[0];
}

// A silent extension must not prevent another connected wallet appearing.
async function available(choice: Choice): Promise<Identified | undefined> {
    let timer: ReturnType<typeof setTimeout>;
    try {
        const wallet = await Promise.race([
            snapshot(choice),
            new Promise<undefined>((resolve) => {
                timer = setTimeout(() => resolve(undefined), 2000);
            }),
        ]);
        if (
            !wallet ||
            (choice.connection &&
                !same(choice.connection.walletId, wallet.address))
        )
            return;
        return { ...wallet, providerId: choice.providerId };
    } catch {
        return;
    } finally {
        clearTimeout(timer);
    }
}

// Read only accounts already exposed to this origin. A menu refresh alone
// cannot change the provider used to submit an existing review.
export async function readFundingWallets(
    pref: FundingPreference = {},
    bind = false
): Promise<Identified[]> {
    const id = bind ? ++discovery : undefined;
    const all = choices(pref);
    const pending = await Promise.all(all.map(available));
    if (bind && id !== discovery) return [];
    const wallets: Identified[] = [];
    pending.forEach((wallet, index) => {
        const provider = all[index].provider;
        if (!wallet) return observed.delete(provider);
        observed.set(provider, wallet.address);
        if (eligible(wallet.address, pref)) wallets.push(wallet);
    });
    const first = preferredFundingWallet(wallets, pref);
    if (bind) {
        selected = undefined;
        if (first) {
            const choice = all.find((c) => c.providerId === first.providerId);
            if (!activeChoice(choice, first.address)) return [];
            selected = previous = { ...choice, address: first.address };
        }
    }
    return first && first !== wallets[0]
        ? [first, ...wallets.filter((w) => w !== first)]
        : wallets;
}

export async function readFundingWallet(
    connect = false,
    preference?: FundingPreference
): Promise<FundingWallet | undefined> {
    if (!connect) {
        const wallets = await readFundingWallets(preference, true);
        const choice = preferredFundingWallet(wallets, preference);
        if (!choice || preference) return choice;
        const { address, chainId, name } = choice;
        return { address, chainId, name };
    }
    gesture();
    const id = ++discovery;
    const pref = preference ?? {};
    const choice = promptChoice(pref);
    if (!choice) throw Error("wallet");
    // Never cascade a declined or locked wallet into a different prompt.
    try {
        await choice.provider.request({ method: "eth_requestAccounts" });
    } catch (e) {
        throw Error(cancelled(e) ? "cancelled" : "wallet");
    }
    const wallet = await available(choice);
    if (id !== discovery) return;
    selected = undefined;
    if (!wallet) throw Error("wallet");
    observed.set(choice.provider, wallet.address);
    if (
        !eligible(wallet.address, pref) ||
        !preferredFundingWallet([wallet], pref) ||
        !activeChoice(choice, wallet.address)
    )
        throw Error("account");
    selected = previous = { ...choice, address: wallet.address };
    if (preference) return wallet;
    const { address, chainId, name } = wallet;
    return { address, chainId, name };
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
        !activeChoice(choice, source) ||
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
            !activeChoice(choice, source)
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
