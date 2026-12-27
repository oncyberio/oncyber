import type { PrivyClient } from "./provider";
import {
    embeddedLink,
    previewWalletLinks,
    verifiedWallets,
    type Principal,
} from "./identity";
import { checkBinding, gameSubject } from "./oncyberSession";
import { OUSD, RECIPIENT, address, same } from "../../mainnet/terms";
import type { PreviewIssue } from "../../mainnet/previewIssues";
import { verifyWalletOwner } from "./verifyWalletOwner";

type User = Awaited<ReturnType<ReturnType<PrivyClient["users"]>["_get"]>>;
type Wallet = ReturnType<typeof previewWalletLinks>[number];

function gameAddress(wallet: Wallet, person: Principal) {
    if (
        wallet.connector_type !== "embedded" ||
        wallet.wallet_client_type !== "privy" ||
        wallet.wallet_client !== "privy" ||
        !address(wallet.address) ||
        same(wallet.address, person.id) ||
        same(wallet.address, person.parent) ||
        same(wallet.address, RECIPIENT) ||
        same(wallet.address, OUSD)
    )
        return;
    return wallet.address;
}

// Preserve provider-verified Google and JWT links when normalizing Ethereum
// wallet metadata. Never select a signer from a client-supplied wallet list.
function accountLinks(person: Principal, user: User, sub: string) {
    checkBinding(user, sub);
    const identity = user.linked_accounts.filter(
        (l) => l.type === "custom_auth" || l.type === "google_oauth"
    );
    const links = [...identity, ...previewWalletLinks(user.linked_accounts)];
    if (!verifiedWallets(person, user.id, links, "tempo", sub))
        throw Error("account");
    return links;
}

// The authenticated subject and Oncyber identity must agree before any
// independent lookup of the signer or owner quorum.
export async function tempoSigner(
    privy: PrivyClient,
    person: Principal,
    user: User,
    sub: string
): Promise<ReturnType<typeof accountLinks> | PreviewIssue> {
    const links = accountLinks(person, user, sub);
    const candidates = links.filter((link): link is Wallet =>
        embeddedLink(link)
    );
    if (!candidates.length) return links;
    if (candidates.length !== 1) return "preview-multiple";
    const wallet = candidates[0];
    if (!(wallet.verified_at > 0)) return "preview-sync";
    const owner = gameAddress(wallet, person);
    if (!owner) return "preview-signer";
    if (
        (wallet.user_can_sign != null && wallet.user_can_sign !== true) ||
        (wallet.delegated != null && wallet.delegated !== false) ||
        (wallet.imported != null && wallet.imported !== false)
    )
        return "preview-policy";
    if (wallet.recovery_method !== "privy-v2") {
        if (!wallet.recovery_method) return "preview-sync";
        const settings = await privy.apps().getSettings();
        return settings.embedded_wallet_config.mode ===
            "legacy-embedded-wallets-only"
            ? "preview-upgrade"
            : "preview-migration";
    }
    if (!wallet.id) return "preview-sync";
    if (
        wallet.user_can_sign == null ||
        wallet.delegated == null ||
        wallet.imported == null
    ) {
        // Fill missing fields on the server's copy only after confirming
        // sole ownership independently. Never override an explicit denial.
        if (
            !(await verifyWalletOwner(privy, user.id, {
                id: wallet.id,
                address: owner,
            }))
        )
            return "preview-owner";
        wallet.user_can_sign = true;
        wallet.delegated = false;
        wallet.imported = false;
    }
    return links;
}

// Read-only profile lookup. Neither the wallet address nor the Privy user
// ID comes from the browser. A provider failure must never look like zero.
export async function profileWallet(
    privy: PrivyClient,
    person: Principal,
    appId: string
) {
    const sub = gameSubject(appId, person.id);
    let user: User;
    try {
        user = await privy.users().getByCustomAuthID({ custom_user_id: sub });
    } catch (error) {
        // This dedicated app has no other sign-in path. A 404 here only
        // means this Oncyber identity has not made a wallet yet.
        if (error?.status === 404) return undefined;
        throw error;
    }
    if (user.frozen_at || user.is_guest) throw Error("account");
    const links = accountLinks(person, user, sub);
    const embedded = links.filter((link): link is Wallet => embeddedLink(link));
    if (!embedded.length) return undefined;
    if (embedded.length !== 1 || !(embedded[0].verified_at > 0))
        throw Error("wallet");
    const owner = gameAddress(embedded[0], person);
    if (!owner) throw Error("wallet");
    return owner;
}

export async function profileBalance(
    privy: PrivyClient,
    person: Principal,
    appId: string
) {
    const owner = await profileWallet(privy, person, appId);
    if (!owner) return "0";
    const { tempoBalance } = await import("./tempoBalance");
    return (await tempoBalance(owner)).toString();
}
