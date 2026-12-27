import type { EmbeddedTempo } from "./embedded";
import { address, hash, same } from "./terms";
import { relayRecipient, validRelayInput } from "./relayFunding";
export type DirectDeposit = { amount: string; source: string; owner: string };

export function canFund(
    wallet: EmbeddedTempo,
    direct?: DirectDeposit,
    walletFunding = true
) {
    return (
        !!wallet &&
        (direct
            ? !!wallet.fundFromWallet &&
              walletFunding &&
              same(direct.owner, wallet.address) &&
              relayRecipient(wallet.address) &&
              validRelayInput(direct.amount) &&
              address(direct.source) &&
              !same(direct.source, wallet.address)
            : !!wallet.addFunds)
    );
}
export async function fundEmbedded(
    wallet: EmbeddedTempo,
    signal: AbortSignal,
    direct?: DirectDeposit
): Promise<string | undefined> {
    if (!direct) {
        await wallet.addFunds(signal);
        return;
    }
    try {
        const transaction = await wallet.fundFromWallet(
            signal,
            direct.amount,
            direct.source
        );
        if (!hash(transaction)) throw Error("pending");
        return transaction;
    } catch (error) {
        if (error?.message === "account") throw Error("source-changed");
        if (error?.message === "pending") throw Error("check-wallet");
        if (error?.message === "unavailable") throw Error("wallet-review");
        throw error;
    }
}
