// Only these messages can be shown for a failed wallet check. Provider
// responses may include credentials or account data.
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
    "preview-jwt-token":
        "Privy rejected your sign-in. Oncyber needs to check the JWT signing key and claims.",
    "preview-jwt-origin":
        "Privy couldn’t verify this site. Oncyber needs to check its allowed domains.",
    "preview-jwt-disabled":
        "Oncyber needs to enable client-side JWT sign-in in Privy.",
    "preview-jwt-storage":
        "Allow browser storage for this site and Privy, then try again.",
    "preview-jwt-network":
        "Couldn’t reach Privy. Check your connection and content blockers, then try again.",
    "preview-jwt-rate":
        "Too many sign-in attempts. Wait a minute and try again.",
    "preview-jwt-access":
        "Privy denied wallet access. Contact Oncyber to check your account’s access.",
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

function missingProvider(value: unknown) {
    const text = "App does not have a configured external auth provider";
    return value === text || value === text + ".";
}

// Privy React wraps API codes as privyErrorCode. Never forward the SDK
// error, its message, or an unrecognized code to checkout.
export function jwtIssue(error: unknown): PreviewIssue {
    if (missingProvider(error)) return "preview-jwt-disabled";
    if (!error || typeof error !== "object") return "preview-jwt";
    const { privyErrorCode, code, name, status, message, data } = error as {
        privyErrorCode?: unknown;
        code?: unknown;
        name?: unknown;
        status?: unknown;
        message?: unknown;
        data?: { error?: unknown; message?: unknown };
    };
    if (
        missingProvider(message) ||
        missingProvider(data?.error) ||
        missingProvider(data?.message)
    )
        return "preview-jwt-disabled";
    switch (privyErrorCode ?? code) {
        case "missing_or_invalid_token":
        case "invalid_credentials":
        case "invalid_data":
            return "preview-jwt-token";
        case "invalid_origin":
        case "missing_origin":
            return "preview-jwt-origin";
        case "disallowed_login_method":
            return "preview-jwt-disabled";
        case "missing_or_invalid_privy_app_id":
        case "missing_or_invalid_privy_client_id":
            return "preview-credentials";
        case "session_storage_unavailable":
            return "preview-jwt-storage";
        case "client_request_timeout":
            return "preview-jwt-network";
        case "too_many_requests":
            return "preview-jwt-rate";
        case "allowlist_rejected":
        case "max_accounts_reached":
            return "preview-jwt-access";
    }
    if (status === 401) return "preview-jwt-token";
    if (status === 403) return "preview-jwt-access";
    if (status === 429) return "preview-jwt-rate";
    if (name === "SecurityError" || name === "QuotaExceededError")
        return "preview-jwt-storage";
    // Privy reports a null HTTP status when the request had no response.
    if (
        status === null ||
        status === 0 ||
        status === 408 ||
        (typeof status === "number" && status >= 500 && status < 600) ||
        name === "NetworkError" ||
        name === "TimeoutError"
    )
        return "preview-jwt-network";
    return "preview-jwt";
}
