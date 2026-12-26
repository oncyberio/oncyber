import { routeMoment } from "../routing";
import { utils } from "ethers";

export type Principal = {
    id: string;
    method: "google" | "wallet";
    googleSubject?: string;
    parent?: string;
};
type Link = {
    type?: string;
    address?: string;
    verified_at?: number;
    latest_verified_at?: number | null;
    first_verified_at?: number | null;
    subject?: string;
    custom_user_id?: string;
    chain_type?: string;
    wallet_client?: string;
    wallet_client_type?: string;
    connector_type?: string;
    user_can_sign?: boolean;
    recovery_method?: string;
    delegated?: boolean;
    imported?: boolean;
    id?: string;
};

function ethereumWallets(verified: Link[]) {
    const wallets = verified.filter(
        (l) => l.type === "wallet" && l.chain_type === "ethereum"
    );
    return wallets;
}

// Normalize only server-fetched Ethereum links for wallet verification and profile reads.
// Privy's current wallet fields may be present without the older aliases.
// Never derive signing authority or delegation flags from the client.
export function previewWalletLinks(links: Link[]) {
    return ethereumWallets(links).map((link) => {
        const verified =
            link.verified_at ??
            link.latest_verified_at ??
            link.first_verified_at;
        const embedded =
            link.connector_type === "embedded" &&
            link.wallet_client_type === "privy";
        const external =
            !!link.connector_type &&
            link.connector_type !== "embedded" &&
            !!link.wallet_client_type &&
            link.wallet_client_type !== "privy" &&
            !link.id &&
            !link.recovery_method;
        return {
            ...link,
            verified_at: Number.isSafeInteger(verified) ? verified : 0,
            wallet_client:
                link.wallet_client ??
                (embedded ? "privy" : external ? "unknown" : undefined),
        };
    });
}

export const embeddedLink = (l: Link) =>
    l.connector_type === "embedded" ||
    l.wallet_client === "privy" ||
    l.wallet_client_type === "privy" ||
    l.wallet_client === "privy-v2" ||
    l.wallet_client_type === "privy-v2";

function ethereum(value: unknown): value is string {
    return (
        typeof value === "string" &&
        utils.isAddress(value) &&
        !/^0x0{40}$/i.test(value)
    );
}

export function principal(
    id: string,
    user: Record<string, unknown>,
    linked: { id: string; data: Record<string, unknown> }[],
    googleSubject?: string
): Principal {
    if (!id || user.walletId !== id.toLowerCase())
        throw Error("Identity mismatch");
    if (user.type === "web3" && ethereum(id))
        return { id, method: "wallet", parent: id.toLowerCase() };
    if (
        user.type !== "web2" ||
        user.providerId !== "google.com" ||
        !googleSubject
    )
        throw Error("Unsupported account");
    const ids = user.linkedAccounts ?? [];
    if (
        !Array.isArray(ids) ||
        ids.length !== linked.length ||
        new Set(ids).size !== ids.length
    )
        throw Error("Incomplete links");
    const parents: string[] = [];
    for (const { id: key, data } of linked) {
        if (!ids.includes(key) || key !== data.accountId)
            throw Error("Link mismatch");
        if (data.chainType === "ethereum" || ethereum(key)) {
            if (
                data.type !== "web3" ||
                data.chainType !== "ethereum" ||
                !ethereum(key)
            )
                throw Error("Unknown parent");
            parents.push(key.toLowerCase());
        }
    }
    if (parents.length > 1) throw Error("Choose a primary wallet first");
    return { id, method: "google", googleSubject, parent: parents[0] };
}

// An Oncyber session and Privy session must prove the same primary login.
// A linked parent must also be a verified external wallet on this Privy user.
export function verifiedWallets(
    person: Principal,
    subject: string,
    links: Link[],
    network?: "tempo",
    customSubject?: string
) {
    if (!subject || !subject.startsWith("did:privy:"))
        throw Error("Missing subject");
    const verified = links.filter((l) => l.verified_at > 0);
    // Only the Tempo endpoint may use a server-issued Oncyber subject.
    // A pre-existing Google link must still agree with that identity.
    if (customSubject) {
        const bindings = verified.filter((l) => l.type === "custom_auth");
        if (
            network !== "tempo" ||
            bindings.length !== 1 ||
            bindings[0].custom_user_id !== customSubject
        )
            throw Error("Wrong Oncyber account");
    }
    if (
        person.method === "google" &&
        (!customSubject || verified.some((l) => l.type === "google_oauth")) &&
        (!person.googleSubject ||
            !verified.some(
                (l) =>
                    l.type === "google_oauth" &&
                    l.subject === person.googleSubject
            ))
    )
        throw Error("Wrong Google login");
    if (person.method === "wallet" && !person.parent)
        throw Error("Missing parent");
    const wallets = ethereumWallets(verified);
    if (
        person.parent &&
        (!customSubject ||
            wallets.some((l) => l.connector_type !== "embedded")) &&
        !wallets.some(
            (l) =>
                !embeddedLink(l) &&
                l.wallet_client === "unknown" &&
                l.address?.toLowerCase() === person.parent
        )
    )
        return null;
    return wallets;
}

export function deliveryFor(
    person: Principal,
    subject: string,
    links: Link[],
    network?: "tempo",
    customSubject?: string
) {
    const wallets = verifiedWallets(
        person,
        subject,
        links,
        network,
        customSubject
    );
    if (!wallets) return { needs: "link" as const, parent: person.parent };
    const embedded = wallets.filter(embeddedLink);
    if (!embedded.length) return { needs: "create" as const };
    const wallet = embedded[0];
    if (
        embedded.length !== 1 ||
        !wallet.id ||
        wallet.connector_type !== "embedded" ||
        wallet.wallet_client_type !== "privy" ||
        wallet.wallet_client !== "privy" ||
        wallet.user_can_sign !== true ||
        wallet.delegated !== false ||
        wallet.imported !== false ||
        !ethereum(wallet.address)
    )
        throw Error("Unverified embedded wallet");
    // Tempo type 118 requires a Unified signer. Check the very same
    // verified link instead of selecting by address a second time.
    if (network === "tempo" && wallet.recovery_method !== "privy-v2")
        throw Error("Unsupported signer");
    const route = routeMoment({
        account: person.id,
        privySubject: subject,
        embedded: [
            {
                subject,
                chainType: "ethereum",
                address: wallet.address,
                provider: "privy",
            },
        ],
        verifiedEthereumParents: person.parent
            ? [{ account: person.id, address: person.parent, primary: true }]
            : [],
    });
    return {
        needs: "ready" as const,
        wallet: route.mintTo,
        ...(network === "tempo" ? { walletId: wallet.id } : {}),
        recipient: route.recipient,
    };
}
