import { providers, utils } from "ethers";
import { CHAIN, OUSD } from "../../mainnet/terms";

const token = new utils.Interface([
    "function balanceOf(address owner) view returns (uint256)",
]);

// Reuse the API's ethers runtime. No wallet SDK or signer is needed to
// read an ERC-20 balance. Check the actual RPC chain before the call.
export async function tempoBalance(owner: `0x${string}`) {
    const rpc = new providers.StaticJsonRpcProvider(
        { url: "https://rpc.tempo.xyz", timeout: 5000 },
        CHAIN
    );
    if (Number(await rpc.send("eth_chainId", [])) !== CHAIN)
        throw Error("network");
    const data = token.encodeFunctionData("balanceOf", [owner]);
    const result = await rpc.call({ to: OUSD, data }, "latest");
    if (!utils.isHexString(result, 32)) throw Error("balance");
    return BigInt(result);
}
