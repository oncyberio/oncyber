// Shared by prebuild, Next and the host APIs. Making the app ID available
// to every branch grants no signing authority.
const origins = require("./origins.json");
const tempoAppId = "cmxp5lanf003w0hjjo7n5fi7u";

function embeddedMode(env) {
    return !env.PRIVY_GAME_WALLET || env.PRIVY_GAME_WALLET === "tempo-mainnet";
}

function credentials(env) {
    const secret = env.PRIVY_TEMPO_APP_SECRET?.trim();
    // The visitor app and its issuer credentials are a separate integration.
    if (env.PRIVY_TEMPO_APP_ID?.trim() !== tempoAppId || !secret) return;
    return { appId: tempoAppId, appSecret: secret };
}

// One project setting selects the signing site. Never infer it from a
// request, deployment alias, PR or arbitrary branch URL.
function selectedOrigin(env) {
    if (
        env.VERCEL !== "1" ||
        env.VERCEL_GIT_REPO_OWNER !== "oncyberio" ||
        env.VERCEL_GIT_REPO_SLUG !== "oncyber" ||
        env.VERCEL_GIT_PULL_REQUEST_ID ||
        env.GAME_TEMPO_MAINNET === "off"
    )
        return;
    const selected = env.PRIVY_GAME_SIGNING_ORIGIN;
    if (selected === origins.preview || selected === origins.production)
        return selected;
}

// Other first-party previews may open the trusted site. This public URL
// never enables the local payment SDK, wallet APIs or signing credentials.
function tempoCheckoutHost(env) {
    const selected = selectedOrigin(env);
    const branch = env.VERCEL_GIT_COMMIT_REF;
    if (
        !selected ||
        env.VERCEL_ENV !== "preview" ||
        (env.VERCEL_TARGET_ENV && env.VERCEL_TARGET_ENV !== "preview") ||
        !branch?.trim() ||
        branch === (selected === origins.preview ? "dev-commerce" : "main") ||
        env.GAMES_PREVIEW === "0" ||
        env.LUNA_SHARED_BUILD === "0" ||
        env.PRIVY_TEMPO_APP_ID !== tempoAppId ||
        !embeddedMode(env)
    )
        return;
    return selected;
}

function tempoOrigin(env) {
    const selected = selectedOrigin(env);
    if (
        selected === origins.preview &&
        env.VERCEL_ENV === "preview" &&
        env.VERCEL_GIT_COMMIT_REF === "dev-commerce"
    )
        return origins.preview;
    // A merge or a partial production configuration must leave payments
    // off. In particular, never switch a signed-in player to direct Tempo.
    if (
        selected === origins.production &&
        env.VERCEL_ENV === "production" &&
        env.VERCEL_GIT_COMMIT_REF === "main" &&
        embeddedMode(env) &&
        credentials(env) &&
        env.PRIVY_GAME_SESSION_KEY?.length >= 32 &&
        env.PRIVY_GAME_JWT_PRIVATE_KEY?.trim()
    )
        return origins.production;
}

function tempoMainnetEnabled(env) {
    return !!tempoOrigin(env);
}

function tempoEmbeddedEnabled(env) {
    return tempoMainnetEnabled(env) && embeddedMode(env);
}

function tempoPrivyApp(env) {
    if (tempoEmbeddedEnabled(env)) return credentials(env);
}

module.exports = {
    tempoAppId,
    tempoCheckoutHost,
    tempoOrigin,
    tempoMainnetEnabled,
    tempoEmbeddedEnabled,
    tempoPrivyApp,
};
