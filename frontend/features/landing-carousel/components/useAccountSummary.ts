import { useContext } from "react";
import { UserContext } from "@components/context/UserContext";
import { useCyberTranslation } from "@components/context/I18nContext";
import { nodeEnv } from "@env";
import {
    useAccountWallet,
    type AccountWallet,
} from "@features/games/commerce/accountWallet";

// A repeatable ticket number for display only. It grants no access, can
// collide, and never goes into the profile, a payment or a room identifier.
function unnamedTicket(account: string) {
    const seed = "oncyber-display/" + account.toLowerCase();
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++)
        hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    return "NoName #" + String((hash >>> 0) % 10000).padStart(4, "0");
}

export interface AccountSummary {
    signedIn: boolean;
    /** "@summer", a ticket number, or "My account". */
    name: string;
    /** There is no name of their own yet. */
    unnamed: boolean;
    photo?: string;
    wallet?: AccountWallet;
    /** What is on it, as it is written beside the name. */
    balance: string;
}

/**
 * Who the visitor is and what they have, as the corner at the top right
 * says it: over the landing, a world and the Start screen alike.
 */
export function useAccountSummary(
    /** Their account is open: the balance is read again. */
    open = false
): AccountSummary {
    const { user, userData, authenticated, isAnonymous, isSignedIn } =
        useContext(UserContext);
    const { t } = useCyberTranslation();
    const signedIn = !!(user?.id && authenticated && !isAnonymous);
    const wallet = useAccountWallet(
        signedIn && isSignedIn ? String(user.id) : undefined,
        open
    );
    const username = userData?.username?.replace(/^@/, "");
    // This reported placeholder is presentation only. Do not hide other
    // underscored names or write a replacement to the profile.
    const unnamed = !!(
        nodeEnv.GAME_COMMERCE &&
        signedIn &&
        (!username || username.toLowerCase() === "regulatory_tomato")
    );
    return {
        signedIn,
        unnamed,
        name: unnamed
            ? unnamedTicket(String(user.id))
            : username
            ? `@${username}`
            : t("My account"),
        photo: userData?.avatar?.trim() || undefined,
        wallet,
        balance: wallet?.mainnet
            ? wallet.amount ??
              (wallet.spendable ? `${wallet.spendable} ${t("available")}` : "")
            : wallet?.amount
            ? `${t("Test")} ${wallet.amount}`
            : "",
    };
}
