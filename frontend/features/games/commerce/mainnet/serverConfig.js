// Shared by preview preparation, Next config and the host-only wallet API.
const tempoAppId = "cmxp5lanf003w0hjjo7n5fi7u";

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

// A missing secret must not change the payer to an external wallet.
function tempoEmbeddedEnabled(env) {
    return (
        tempoMainnetEnabled(env) &&
        (!env.PRIVY_GAME_WALLET || env.PRIVY_GAME_WALLET === "tempo-mainnet")
    );
}

function tempoPrivyApp(env) {
    if (!tempoEmbeddedEnabled(env)) return;
    // The original visitor app remains separate. Never pair its keys with
    // a different app ID, or let a stale branch override select it.
    const dedicated =
        env.PRIVY_TEMPO_APP_ID != null || env.PRIVY_TEMPO_APP_SECRET != null;
    const id = dedicated
        ? env.PRIVY_TEMPO_APP_ID ?? tempoAppId
        : env.PRIVY_APP_ID;
    const secret = dedicated
        ? env.PRIVY_TEMPO_APP_SECRET
        : env.PRIVY_APP_SECRET;
    if (id?.trim() !== tempoAppId || !secret?.trim()) return;
    return { appId: tempoAppId, appSecret: secret.trim() };
}

module.exports = {
    tempoAppId,
    tempoMainnetEnabled,
    tempoEmbeddedEnabled,
    tempoPrivyApp,
};
