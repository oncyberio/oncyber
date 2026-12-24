import { utils, BigNumber } from "ethers";
import {
    abi,
    chainId,
    priceFor,
    signedBy,
    type Card,
    type Capability,
} from "./postcard";
export type Quote = {
    card: Card;
    signature: string;
    gasWei: string;
    rate: string;
};
export function checkedPayment(
    capability: Capability,
    expected: Card,
    quote: Quote
) {
    const { card, signature, rate, gasWei } = quote;
    if (
        !card ||
        !/^[1-9][0-9]{0,20}$/.test(gasWei) ||
        expected.deadline <= Date.now() / 1000 + 15 ||
        expected.deadline > Date.now() / 1000 + 300 ||
        priceFor(rate) !== expected.priceWei ||
        !signedBy(
            capability.contract,
            expected,
            signature,
            capability.issuer
        ) ||
        !signedBy(capability.contract, card, signature, capability.issuer)
    )
        throw Error("Changed or expired quote");
    // Derive everything locally. Neither the game nor the server supplies a raw transaction.
    return {
        chainId,
        from: expected.recipient,
        to: capability.contract,
        value: BigNumber.from(expected.priceWei).toHexString(),
        data: abi.encodeFunctionData("collect", [expected, signature]),
    };
}
export function eth(wei: string) {
    return utils.formatEther(wei);
}
type ParentProvider = {
    request: (data: { method: string; params?: unknown[] }) => Promise<unknown>;
};
export async function sendParent(
    provider: ParentProvider,
    payment: ReturnType<typeof checkedPayment>,
    signal: AbortSignal
) {
    const accounts = await provider.request({ method: "eth_accounts" });
    const chain = await provider.request({ method: "eth_chainId" });
    if (
        !Array.isArray(accounts) ||
        accounts[0]?.toLowerCase() !== payment.from ||
        Number(chain) !== chainId ||
        signal.aborted
    )
        throw Error("Wrong connected wallet");
    return provider.request({
        method: "eth_sendTransaction",
        params: [
            {
                ...payment,
                value: utils.hexValue(payment.value),
                chainId: utils.hexValue(chainId),
            },
        ],
    });
}
