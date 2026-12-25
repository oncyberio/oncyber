// Runs only in a build that sells postcards. Exercise the same read-only checks as
// a signed-in visitor without handling a session or publishing a postcard.
// Never stringify provider errors. They may contain authenticated URLs.
const { join, dirname } = require("node:path");
const { readFileSync } = require("node:fs");
const kit = join(__dirname, "../../features/games/commerce/moments/sepolia");
let phase = "packages";
async function check() {
    const ts = require("typescript");
    const load = require("node:module").createRequire(join(kit, "chain.ts"));
    load("sharp");
    // Resolve only the fixed local entry points in this short-lived child.
    require.extensions[".ts"] = (mod, file) => {
        if (dirname(file) !== kit) throw Error("unexpected import");
        const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                esModuleInterop: true,
                resolveJsonModule: true,
            },
        });
        mod._compile(outputText, file);
    };
    const { postcardOrigin } = load("../../mainnet/serverConfig.js");
    const { trialConfig } = load("./serverConfig.ts");
    const { chain } = load("./chain.ts");
    phase = "configuration";
    const cfg = trialConfig(process.env, postcardOrigin(process.env));
    if (!cfg) throw Error();
    phase = "network";
    await chain(cfg).ready();
    phase = "starter";
    const { PrivyClient } = load("@privy-io/node");
    await load("./starter.ts").verifyPool(
        new PrivyClient({ appId: cfg.appId, appSecret: cfg.appSecret })
    );
    console.log("Sepolia starter wallet and spending policy verified");
    console.log(
        "Sepolia preflight verified contract, payees, issuer policy and price feed"
    );
}
check().catch(() => {
    console.log("Sepolia preflight unavailable at", phase);
    process.exitCode = 1;
});
