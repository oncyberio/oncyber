// Only these messages can be shown for a failed wallet check. Provider
// responses may include credentials or account data and stay on the server.
export const previewIssues = {
    "preview-app":
        "Game payments are paused. This preview is missing its Privy app credentials.",
    "preview-login":
        "Sign out, then sign in to Oncyber here with your primary wallet or Google account.",
    "preview-session": "Privy couldn’t confirm your sign-in. Try again.",
    "preview-credentials":
        "Privy rejected this preview’s app credentials. Oncyber needs to update them.",
    "preview-provider":
        "Couldn’t load your wallet from Privy. Try again in a moment.",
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
        "Tempo is waiting for Privy to enable TEE execution for this app.",
    "preview-jwt":
        "Privy couldn’t verify your Oncyber sign-in. Try again in a moment.",
    "preview-config":
        "Game wallet sign-in isn’t available on this preview yet.",
    "preview-migration":
        "Privy hasn’t finished upgrading your game wallet for Tempo. Try again in a moment.",
    "preview-verify": "Couldn’t complete the wallet check. Please try again.",
};

export type PreviewIssue = keyof typeof previewIssues;
export function isPreviewIssue(value: unknown): value is PreviewIssue {
    return typeof value === "string" && Object.hasOwn(previewIssues, value);
}
