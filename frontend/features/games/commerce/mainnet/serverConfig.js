// Used only by Vercel preparation, Next config and the server endpoint.
// The client build gets a boolean. Never put the returned pair in Next's env.
function tempoMainnetEnabled(env) {
    return (
        env.VERCEL === "1" &&
        env.VERCEL_ENV === "preview" &&
        env.VERCEL_GIT_COMMIT_REF === "dev-commerce" &&
        env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
        env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
        !env.VERCEL_GIT_PULL_REQUEST_ID &&
        env.GAME_TEMPO_MAINNET !== "off"
    );
}

function tempoPrivyApp(env) {
    if (!tempoMainnetEnabled(env)) return;
    if (env.PRIVY_GAME_WALLET && env.PRIVY_GAME_WALLET !== "tempo-mainnet")
        return;

    // Default to Oncyber's visitor app. A partial override must never mix
    // credentials or silently switch the player to a different app.
    const override = env.PRIVY_TEMPO_APP_ID || env.PRIVY_TEMPO_APP_SECRET;
    const appId = override ? env.PRIVY_TEMPO_APP_ID : env.PRIVY_APP_ID;
    const appSecret = override
        ? env.PRIVY_TEMPO_APP_SECRET
        : env.PRIVY_APP_SECRET;
    if (!appId?.trim() || !appSecret?.trim()) return;
    return { appId: appId.trim(), appSecret: appSecret.trim() };
}

module.exports = { tempoMainnetEnabled, tempoPrivyApp };
