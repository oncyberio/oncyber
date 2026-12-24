import { utils, constants } from "ethers";
import { creator, oncyber } from "./postcard";
import pilot from "./pilot.json";

function endpoint(url: string | undefined) {
    return (
        typeof url === "string" &&
        /^https:\/\/[^/?#@\s]+(?:[/?][^#\s]*)?$/.test(url)
    );
}
export function trialConfig(
    env: NodeJS.ProcessEnv,
    origin: string | undefined
) {
    const hosted =
        env.VERCEL === "1" &&
        env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
        env.VERCEL_GIT_REPO_SLUG === "oncyber";
    const defaults = hosted ? pilot : undefined;
    if (
        env.VERCEL_ENV !== "preview" ||
        env.VERCEL_GIT_COMMIT_REF !== "dev-commerce" ||
        origin !== "https://oncyber-git-dev-commerce-oncyber.vercel.app" ||
        (env.MOMENTS_NETWORK ?? defaults?.network) !== "sepolia"
    )
        return;
    const {
        PRIVY_APP_ID: appId,
        PRIVY_APP_SECRET: appSecret,
        MOMENTS_ISSUER_ID: issuerId = defaults?.issuerId,
        MOMENTS_ISSUER_ADDRESS: signer = defaults?.issuer,
        MOMENTS_ISSUER_POLICY: policy = defaults?.policy,
        MOMENTS_CONTRACT: address = defaults?.contract,
        MOMENTS_RUNTIME_HASH: codeHash = defaults?.runtime,
        // Only fall back for missing settings. An explicitly blank override
        // disables the trial. The RPC clients verify both chain IDs.
        MOMENTS_SEPOLIA_RPC:
            rpc = "https://ethereum-sepolia-rpc.publicnode.com",
        MOMENTS_ETHEREUM_RPC: prices = env.NEXT_PUBLIC_ETH_MAINNET_RPC,
        MOMENTS_PINATA_TOKEN: pin = env.PINATA_JWT_KEY,
    } = env;
    if (
        !appId ||
        !appSecret ||
        !issuerId ||
        !policy ||
        !pin ||
        !rpc ||
        !prices ||
        !endpoint(rpc) ||
        !endpoint(prices) ||
        rpc === prices ||
        !codeHash ||
        !/^0x[0-9a-f]{64}$/.test(codeHash) ||
        !address ||
        !signer ||
        !utils.isAddress(signer) ||
        !utils.isAddress(address)
    )
        return;
    const issuer = utils.getAddress(signer),
        contract = utils.getAddress(address);
    if (
        hosted &&
        (contract !== pilot.contract ||
            issuer !== pilot.issuer ||
            issuerId !== pilot.issuerId ||
            policy !== pilot.policy ||
            codeHash !== pilot.runtime)
    )
        return;
    if (
        new Set([constants.AddressZero, issuer, contract, creator, oncyber])
            .size !== 5
    )
        return;
    return {
        appId,
        appSecret,
        issuerId,
        issuer,
        policy,
        contract,
        codeHash,
        rpc,
        prices,
        pin,
        origin,
    };
}
export type Config = NonNullable<ReturnType<typeof trialConfig>>;
