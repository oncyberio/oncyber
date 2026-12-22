// Only these messages can be shown for a failed wallet check. Provider
// responses may include credentials or account data and stay on the server.
export const previewIssues = {
    "preview-account":
        "Sign in to Oncyber with the invited wallet to use this link.",
    "preview-cancelled": "Privy sign-in closed. You can try again.",
    "preview-session": "Privy couldn’t confirm your sign-in. Try again.",
    "preview-credentials":
        "Privy rejected this preview’s app credentials. Oncyber needs to update them.",
    "preview-provider":
        "Couldn’t load your wallet from Privy. Try again in a moment.",
    "preview-mismatch":
        "Privy is signed in with a different wallet. Sign in with the Oncyber wallet ending in E119.",
    "preview-proof":
        "Privy hasn’t verified your Oncyber wallet yet. Try again in a moment.",
    "preview-sync":
        "Your game wallet is still syncing with Privy. Try again in a moment.",
    "preview-signer":
        "Privy returned an unexpected wallet for this account. Payment is paused.",
    "preview-multiple":
        "Privy found more than one game wallet. Oncyber needs to confirm which one to use.",
    "preview-policy":
        "Oncyber requires a game wallet you control directly. Imported and delegated wallets can’t pay here.",
    "preview-owner":
        "Privy couldn’t confirm that only you control this game wallet. Payment is paused.",
    "preview-upgrade":
        "Oncyber needs to enable Unified Wallets in Privy before this wallet can pay on Tempo.",
    "preview-migration":
        "Privy hasn’t finished upgrading your game wallet for Tempo. Try again in a moment.",
    "preview-verify": "Couldn’t complete the wallet check. Please try again.",
};

export type PreviewIssue = keyof typeof previewIssues;
export function isPreviewIssue(value: unknown): value is PreviewIssue {
    return typeof value === "string" && Object.hasOwn(previewIssues, value);
}
