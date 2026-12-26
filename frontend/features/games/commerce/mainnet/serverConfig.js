// Shared by prebuild, Next and the host APIs. Making the app ID available
// to every branch grants no signing authority.
const origins = require("./origins.json");
// The two branches whose own preview address may sign payments. One of
// them at a time, by PRIVY_GAME_SIGNING_ORIGIN.
const previews = { "dev-commerce": origins.preview, dev: origins.dev };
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

// A pull request's build never sells or signs. While dev is on its way into
// main, though, Vercel gives every build of dev that pull request's number:
// it is still dev, at dev's own address. A fork's build has another address,
// whatever its branch is called, and only runs once a maintainer allows it.
function pullRequestBuild(env) {
    return !!(
        env.VERCEL_GIT_PULL_REQUEST_ID &&
        !(
            env.VERCEL_GIT_COMMIT_REF === "dev" &&
            "https://" + env.VERCEL_BRANCH_URL === origins.dev
        )
    );
}

// One project setting selects the signing site. Never infer it from a
// request, deployment alias, PR or arbitrary branch URL.
function selectedOrigin(env) {
    if (
        env.VERCEL !== "1" ||
        env.VERCEL_GIT_REPO_OWNER !== "oncyberio" ||
        env.VERCEL_GIT_REPO_SLUG !== "oncyber" ||
        pullRequestBuild(env) ||
        env.GAME_TEMPO_MAINNET === "off"
    )
        return;
    const selected = env.PRIVY_GAME_SIGNING_ORIGIN;
    if (Object.values(origins).includes(selected)) return selected;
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
        (selected === origins.production
            ? branch === "main"
            : previews[branch] === selected) ||
        env.GAMES_PREVIEW === "0" ||
        env.LUNA_SHARED_BUILD === "0" ||
        env.PRIVY_TEMPO_APP_ID !== tempoAppId ||
        !embeddedMode(env)
    )
        return;
    return selected;
}

// Everything the site needs to sign a player in to a game wallet.
function configured(env) {
    return !!(
        embeddedMode(env) &&
        credentials(env) &&
        env.PRIVY_GAME_SESSION_KEY?.length >= 32 &&
        env.PRIVY_GAME_JWT_PRIVATE_KEY?.trim()
    );
}

function tempoOrigin(env) {
    const selected = selectedOrigin(env);
    if (
        selected &&
        env.VERCEL_ENV === "preview" &&
        previews[env.VERCEL_GIT_COMMIT_REF] === selected &&
        (selected !== origins.dev || configured(env))
    )
        return selected;
    // A merge or a partial configuration must leave payments off here, and
    // on dev above. In particular, never switch a signed-in player to direct Tempo.
    if (
        selected === origins.production &&
        env.VERCEL_ENV === "production" &&
        env.VERCEL_GIT_COMMIT_REF === "main" &&
        configured(env)
    )
        return origins.production;
}

// The address whose build carries the shop: dev-commerce always does, dev
// only while it is the site selected to sign payments.
function commerceOrigin(env) {
    if (env.VERCEL_ENV !== "preview") return;
    if (env.VERCEL_GIT_COMMIT_REF === "dev-commerce") return origins.preview;
    if (env.LUNA_SHARED_BUILD !== "0" && tempoOrigin(env) === origins.dev)
        return origins.dev;
}

// Postcards mint on a test network and need the visitor app's keys. Every
// change lands on dev, so there missing keys leave postcards off instead of
// failing the build.
function postcardOrigin(env) {
    const origin = commerceOrigin(env);
    if (
        origin === origins.dev &&
        !(env.PRIVY_APP_ID?.trim() && env.PRIVY_APP_SECRET?.trim())
    )
        return;
    return origin;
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
    pullRequestBuild,
    tempoAppId,
    tempoCheckoutHost,
    tempoOrigin,
    commerceOrigin,
    postcardOrigin,
    tempoMainnetEnabled,
    tempoEmbeddedEnabled,
    tempoPrivyApp,
};
