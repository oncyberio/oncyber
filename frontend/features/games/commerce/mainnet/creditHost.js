const origins = require("./origins.json");
const { tempoOrigin, tempoEmbeddedEnabled, tempoPrivyApp } = require("./serverConfig");

// Merging this page to another branch never enables a sale. Enforce this
// again on the server for every action, including the initial balance read.
function creditHost(env) {
    return env.STUDIO_CREDIT_CHECKOUT === "1" &&
        env.VERCEL_ENV === "preview" &&
        (!env.VERCEL_TARGET_ENV || env.VERCEL_TARGET_ENV === "preview") &&
        env.NEXT_PUBLIC_VERCEL_ENV !== "production" &&
        env.VERCEL_GIT_COMMIT_REF === "dev" &&
        "https://" + env.VERCEL_BRANCH_URL === origins.dev &&
        tempoOrigin(env) === origins.dev && tempoEmbeddedEnabled(env) &&
        !!tempoPrivyApp(env) ? origins.dev : undefined;
}
module.exports = {creditHost};
