import AccountsApi from "@api/accounts/_api";
import type { WalletConnection } from "@dapp/connect";
import { signInErrorFor } from "./signInErrors";

// Real money needs a sign-in made on this very site, which an older session
// may not have. These repeat only that step for the account that is already
// signed in. They never switch accounts, and nothing on the page reloads.

export const isWalletAccount = (account: string) =>
    /^0x[\da-f]{40}$/i.test(account);

const sameAccount = (a: unknown, account: string) =>
    typeof a === "string" &&
    (isWalletAccount(account)
        ? a.toLowerCase() === account.toLowerCase()
        : a === account);

const otherAccount = () => signInErrorFor("confirm/other-account");

async function prove(
    account: string,
    proof: {
        owner: string;
        sig: { type: string; sig?: any; publicKey?: string };
        type: "web2" | "web3";
        providerId: string;
    }
) {
    // No profile details: this must not touch the name or the picture.
    const response: any = await AccountsApi.opts({
        encode: true,
    }).authenticate({ ...proof, userMetadata: {}, linkAccount: "" });
    if (!response?.success) throw signInErrorFor("confirm/refused");
    if (!sameAccount(response.user?.id, account)) throw otherAccount();
}

/**
 * Google keeps its own sign-in in this browser. When it is still there for
 * this account, that is enough, and the visitor sees nothing at all.
 * False means they have to be asked.
 */
export async function confirmQuietly(account: string): Promise<boolean> {
    if (!account || isWalletAccount(account)) return false;
    try {
        const { auth } = await import("./providers");
        await auth.authStateReady();
        const user = auth.currentUser;
        if (!user || user.uid !== account) return false;
        await prove(account, {
            owner: user.uid,
            sig: { type: "web2", sig: await user.getIdToken() },
            type: "web2",
            providerId: "google.com",
        });
        return true;
    } catch {
        return false;
    }
}

/** Google's window. Call it straight from a press, or it is blocked. */
export async function confirmWithGoogle(account: string) {
    const { authServices } = await import("./providers");
    const { user } = await authServices.google.signIn();
    if (user.uid !== account) throw otherAccount();
    await prove(account, {
        owner: user.uid,
        sig: { type: "web2", sig: await user.getIdToken() },
        type: "web2",
        providerId: "google.com",
    });
}

/** One free signature from the wallet this account signs in with. */
export async function confirmWithWallet(
    account: string,
    connection: WalletConnection
) {
    // Asked before signing: the wrong wallet never gets a request.
    if (
        connection.type !== "ethereum" ||
        !sameAccount(connection.walletId, account)
    )
        throw otherAccount();
    const owner = connection.walletId.toLowerCase();
    const { authServices } = await import("./providers");
    const { payload } = await authServices.web3.signIn({
        walletId: owner,
        connection,
    });
    await prove(account, {
        owner,
        sig: payload.sig,
        type: "web3",
        providerId: "ethereum",
    });
}
