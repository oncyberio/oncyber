import type { PrivyClient } from "./provider";
import {
    embeddedLink,
    previewWalletLinks,
    verifiedWallets,
    type Principal,
} from "./identity";
import { GameWalletConflict, gameSubject } from "./oncyberSession";
import { OUSD, RECIPIENT, address, same } from "../../mainnet/terms";
import type { PreviewIssue } from "../../mainnet/previewIssues";
import { verifyWalletOwner } from "./verifyWalletOwner";

type User = Awaited<ReturnType<ReturnType<PrivyClient["users"]>["_get"]>>;
type Wallet = ReturnType<typeof previewWalletLinks>[number];

function checkBinding(user: User, sub: string) {
    const links = user.linked_accounts.filter((l) => l.type === "custom_auth");
    if (
        links.length &&
        (links.length !== 1 ||
            !(links[0].verified_at > 0) ||
            links[0].custom_user_id !== sub)
    )
        throw new GameWalletConflict();
}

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

// Only the invited SIWE path can use this adapter. The active Privy
// subject and the Oncyber parent are proved before any wallet API call.
export async function previewSigner(
    privy: PrivyClient,
    person: Principal,
    user: User,
    appId: string
): Promise<Wallet[] | PreviewIssue> {
    checkBinding(user, gameSubject(appId, person.id));
    const links = previewWalletLinks(user.linked_accounts);
    if (!verifiedWallets(person, user.id, links, "tempo")) {
        const external = links.filter((l) => !embeddedLink(l));
        const mismatch =
            !external.some((l) => same(l.address, person.id)) &&
            external.some(
                (l) =>
                    l.verified_at > 0 &&
                    l.wallet_client === "unknown" &&
                    address(l.address)
            );
        return mismatch ? "preview-mismatch" : "preview-proof";
    }
    const candidates = links.filter(embeddedLink);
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
export async function profileBalance(
    privy: PrivyClient,
    person: Principal,
    appId: string,
    useSession: boolean,
    googleEmail?: string
) {
    const users = privy.users();
    const sub = gameSubject(appId, person.id);
    let user: User;
    try {
        if (useSession)
            user = await users.getByCustomAuthID({ custom_user_id: sub });
        else if (person.method === "wallet")
            user = await users.getByWalletAddress({ address: person.parent });
        else if (googleEmail)
            user = await users.getByEmailAddress({ address: googleEmail });
        else throw Error("account");
    } catch (error) {
        if (error?.status === 404 && !useSession && person.method === "wallet")
            return "0";
        throw error;
    }
    if (user.frozen_at || user.is_guest) throw Error("account");
    checkBinding(user, sub);
    const links = previewWalletLinks(user.linked_accounts);
    const identity = user.linked_accounts.filter(
        (l) => l.type === "custom_auth" || l.type === "google_oauth"
    );
    if (
        !verifiedWallets(
            person,
            user.id,
            [...identity, ...links],
            "tempo",
            useSession ? sub : undefined
        )
    )
        throw Error("account");
    const embedded = links.filter(embeddedLink);
    if (!embedded.length) return "0";
    if (embedded.length !== 1 || !(embedded[0].verified_at > 0))
        throw Error("wallet");
    const owner = gameAddress(embedded[0], person);
    if (!owner) throw Error("wallet");
    const { tempoBalance } = await import("./tempoBalance");
    return (await tempoBalance(owner)).toString();
}
