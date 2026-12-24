import type { EthereumConnection, WalletConnection } from "@dapp/connect";
import { solanaOwner } from "./solanaOwner";
import { address, same } from "./terms";

export type FundingPreference = {
    account?: string;
    destination?: string;
    connection?: WalletConnection | null;
    defaultWallet?: string;
    linkedWallets?: readonly string[];
    // Set only by an explicit choice in this sheet, never by a game.
    providerId?: string;
    sourceAddress?: string;
};

type Events = {
    on?(event: string, callback: () => void): void;
    removeListener?(event: string, callback: () => void): void;
    off?(event: string, callback: () => void): void;
};
type Provider = Events & {
    request(request: { method: string; params?: unknown[] }): Promise<unknown>;
    isMetaMask?: boolean;
    isPhantom?: boolean;
    isCoinbaseWallet?: boolean;
    isRabby?: boolean;
    isBraveWallet?: boolean;
    providers?: Provider[];
};
type Solana = Events & {
    publicKey?: { toString(): string };
    connected?: boolean;
    isConnected?: boolean;
    isPhantom?: boolean;
    name?: string;
};
type Browser = Window & {
    ethereum?: Provider;
    phantom?: { ethereum?: Provider; solana?: Solana };
    solana?: Solana;
};

export type Choice = {
    provider: Provider;
    providerId: string;
    name: string;
    // A login connector such as WalletConnect need not be injected.
    connection?: EthereumConnection;
};

const providerIds = new WeakMap<Provider, string>();
const injected = new WeakSet<Provider>();
let sequence = 0;

export function ethereumLogin({ connection }: FundingPreference) {
    const network = connection?.type;
    return network === "ethereum" ? connection : undefined;
}

export function loginProviderId(pref: FundingPreference) {
    const login = ethereumLogin(pref);
    return login && providerIds.get(login.eth);
}

// The active connection carries the original key. Oncyber account IDs can
// be normalized for lookup, but a Solana address must retain its exact case.
export function fundingLoginAddress({
    account,
    connection,
    defaultWallet,
    linkedWallets = [],
}: FundingPreference = {}): string | undefined {
    const identities = [account, defaultWallet, ...(linkedWallets || [])];
    const key = connection?.walletId;
    if (
        (address(key) || solanaOwner(key)) &&
        (identities.some(
            (id) => id === key || same(id, key) || id === key.toLowerCase()
        ) ||
            !identities.some((id) => address(id) || solanaOwner(id)))
    )
        return key;
    const primary = [account, defaultWallet].find(
        (id) => address(id) || solanaOwner(id)
    );
    if (primary) return primary;
    const linked = (linkedWallets ?? []).filter(
        (id) => address(id) || solanaOwner(id)
    );
    return linked.length === 1 ? linked[0] : undefined;
}

function solanaProviders(pref: FundingPreference): Solana[] {
    if (typeof window === "undefined" || window !== window.top) return [];
    const w = window as Browser;
    const { connection } = pref;
    const network = connection?.type;
    const login = network === "solana" && connection.wallet;
    return Array.from(
        new Set(
            [w.phantom?.solana, w.solana, login].filter(Boolean) as Solana[]
        )
    );
}

// Read-only context for hosted routes. Reading an adapter never calls
// connect(), and an EVM address does not imply a linked Solana address.
export function solanaFundingWallets(pref: FundingPreference = {}) {
    const result: { address: string; name: string }[] = [];
    for (const wallet of solanaProviders(pref)) {
        try {
            if (!(wallet.connected || wallet.isConnected)) continue;
            const address = wallet.publicKey?.toString();
            if (
                !solanaOwner(address) ||
                result.some((w) => w.address === address)
            )
                continue;
            result.push({
                address,
                name:
                    wallet.isPhantom || wallet.name === "Phantom"
                        ? "Phantom"
                        : "Solana wallet",
            });
        } catch {
            // An unavailable extension need not hide an active login adapter.
        }
    }
    return result;
}

export function solanaFundingWallet(pref: FundingPreference = {}) {
    const login = fundingLoginAddress(pref);
    if (solanaOwner(login))
        return solanaFundingWallets(pref).find((w) => w.address === login);
}

// Only local labels and opaque, page-scoped identities cross into the UI.
// Two instances of the same wallet are still distinct providers.
export function choices(pref: FundingPreference = {}): Choice[] {
    if (typeof window === "undefined" || window !== window.top) return [];
    const list = new Map<Provider, Choice>();
    function add(p: Provider, id?: string, connection?: EthereumConnection) {
        if (typeof p?.request !== "function" || list.has(p)) return;
        // A stale sign-in reference must not restore a removed extension.
        // Connectors never injected into this browser are tracked separately.
        if (!connection) injected.add(p);
        else if (injected.has(p)) return;
        const name =
            id === "io.metamask" || id === "io.metamask.flask"
                ? "MetaMask"
                : id === "app.phantom" || p.isPhantom
                ? "Phantom"
                : id === "com.coinbase.wallet" || p.isCoinbaseWallet
                ? "Coinbase Wallet"
                : id === "io.rabby" || p.isRabby
                ? "Rabby"
                : p.isBraveWallet
                ? "Brave Wallet"
                : !id && p.isMetaMask
                ? "MetaMask"
                : connection?.provider === "wallet_connect"
                ? "WalletConnect"
                : "Wallet";
        if (!providerIds.has(p)) providerIds.set(p, "wallet-" + ++sequence);
        list.set(p, {
            provider: p,
            providerId: providerIds.get(p),
            name,
            connection,
        });
    }
    function announce(event: CustomEvent) {
        add(event.detail?.provider, event.detail?.info?.rdns);
    }
    window.addEventListener("eip6963:announceProvider", announce);
    try {
        window.dispatchEvent(new Event("eip6963:requestProvider"));
    } finally {
        window.removeEventListener("eip6963:announceProvider", announce);
    }
    const w = window as Browser;
    const legacy = w.ethereum;
    if (Array.isArray(legacy?.providers))
        legacy.providers.forEach((p) => add(p));
    if (!list.size) add(legacy);
    add(w.phantom?.ethereum, "app.phantom");
    const connection = ethereumLogin(pref);
    if (connection && same(connection.walletId, fundingLoginAddress(pref)))
        add(connection.eth, undefined, connection);
    const login = connection && list.get(connection.eth);
    if (!login) return Array.from(list.values());
    list.delete(login.provider);
    return [login, ...list.values()];
}

export function activeChoice(choice: Choice, source: string) {
    if (typeof window === "undefined" || window !== window.top) return false;
    if (choice.connection)
        return (
            choice.connection.eth === choice.provider &&
            same(choice.connection.walletId, source)
        );
    return choices().some((c) => c.provider === choice.provider);
}

export function watchFundingWallets(
    onChange: () => void,
    pref: FundingPreference = {}
) {
    const cleanup: Array<() => void> = [];
    const refresh = () => onChange();
    function listen(provider: Events, names: string[]) {
        const remove = provider.removeListener ?? provider.off;
        if (!provider.on || !remove) return;
        for (const event of names) {
            try {
                provider.on(event, refresh);
                cleanup.push(() => remove.call(provider, event, refresh));
            } catch {
                // Some adapters implement only their supported event names.
            }
        }
    }
    for (const { provider } of choices(pref))
        listen(provider, [
            "accountsChanged",
            "chainChanged",
            "connect",
            "disconnect",
        ]);
    for (const wallet of solanaProviders(pref))
        listen(wallet, ["accountChanged", "connect", "disconnect"]);
    return () => {
        for (const unsubscribe of cleanup) {
            try {
                unsubscribe();
            } catch {
                // One disconnected extension must not leak other listeners.
            }
        }
    };
}
