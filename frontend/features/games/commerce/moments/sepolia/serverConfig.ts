import { utils, constants } from "ethers";
import { creator, oncyber } from "./postcard";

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
    if (
        env.VERCEL_ENV !== "preview" ||
        env.VERCEL_GIT_COMMIT_REF !== "dev-commerce" ||
        origin !== "https://oncyber-git-dev-commerce-oncyber.vercel.app" ||
        env.MOMENTS_NETWORK !== "sepolia"
    )
        return;
    const {
        PRIVY_APP_ID: appId,
        PRIVY_APP_SECRET: appSecret,
        MOMENTS_ISSUER_ID: issuerId,
        MOMENTS_ISSUER_ADDRESS: signer,
        MOMENTS_ISSUER_POLICY: policy,
        MOMENTS_CONTRACT: address,
        MOMENTS_RUNTIME_HASH: codeHash,
        MOMENTS_SEPOLIA_RPC: rpc,
        MOMENTS_ETHEREUM_RPC: prices,
        MOMENTS_PINATA_TOKEN: pin,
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
