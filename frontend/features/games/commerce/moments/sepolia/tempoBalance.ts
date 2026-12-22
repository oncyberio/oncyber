import { createPublicClient, erc20Abi, http } from "viem";
import { tempo } from "viem/chains";
import { CHAIN, OUSD } from "../../mainnet/terms";

export async function tempoBalance(owner: `0x${string}`) {
    const client = createPublicClient({
        chain: tempo,
        cacheTime: 0,
        transport: http("https://rpc.tempo.xyz", {
            retryCount: 0,
            timeout: 5000,
        }),
    });
    if (tempo.id !== CHAIN || (await client.getChainId()) !== CHAIN)
        throw Error("network");
    return client.readContract({
        address: OUSD,
        abi: erc20Abi,
        functionName: "balanceOf",
        authorizationList: undefined,
        args: [owner],
    });
}
