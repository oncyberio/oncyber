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
        "This game wallet doesn’t support secure payments on Tempo. No funds were moved.",
    "preview-verify": "Couldn’t complete the wallet check. Please try again.",
};

export type PreviewIssue = keyof typeof previewIssues;
export function isPreviewIssue(value: unknown): value is PreviewIssue {
    return typeof value === "string" && Object.hasOwn(previewIssues, value);
}
