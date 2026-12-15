import { utils, constants } from "ethers";

export function trialConfig(
    env: NodeJS.ProcessEnv,
    origin: string | undefined
) {
    // Public to authenticated, supported accounts on one preview alias only.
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
        MOMENTS_RELAY_APP_ID: relayAppId,
        MOMENTS_RELAY_SECRET: relaySecret,
        MOMENTS_RELAY_ID: relayId,
        MOMENTS_RELAY_ADDRESS: sponsor,
        MOMENTS_RELAY_POLICY: policy,
        MOMENTS_CONTRACT: contract,
        MOMENTS_RUNTIME_HASH: codeHash,
        MOMENTS_SEPOLIA_RPC: rpc,
        MOMENTS_PINATA_TOKEN: pin,
    } = env;
    if (
        !appId ||
        !appSecret ||
        !relayAppId ||
        !relaySecret ||
        !relayId ||
        !policy ||
        relayAppId === appId ||
        !pin ||
        appSecret === relaySecret ||
        !rpc ||
        !/^https:\/\/[^/?#@\s]+(?:[/?][^#\s]*)?$/.test(rpc) ||
        !codeHash ||
        !/^0x[0-9a-f]{64}$/.test(codeHash) ||
        !sponsor ||
        !contract ||
        !utils.isAddress(sponsor) ||
        !utils.isAddress(contract) ||
        sponsor === constants.AddressZero ||
        contract === constants.AddressZero ||
        sponsor.toLowerCase() === contract.toLowerCase()
    )
        return;
    return {
        appId,
        appSecret,
        relayAppId,
        relaySecret,
        relayId,
        policy,
        sponsor: utils.getAddress(sponsor),
        contract: utils.getAddress(contract),
        rpc,
        codeHash,
        pin,
        origin,
    };
}
export type Config = NonNullable<ReturnType<typeof trialConfig>>;
