import { tempoPrivyApp } from "@features/games/commerce/mainnet/serverConfig";
import { identify } from "@features/games/commerce/moments/sepolia/person";
import { privyClient } from "@features/games/commerce/moments/sepolia/privy";
import { profileWallet } from "@features/games/commerce/moments/sepolia/tempoAccount";
import { same } from "@features/games/commerce/mainnet/terms";

export async function verifyCreditWallet(owner: string, payer: string) {
    const credentials = tempoPrivyApp(process.env);
    if (!credentials) throw Error("Wallet unavailable.");
    const [{ person }, privy] = await Promise.all([
        identify(owner),
        privyClient(credentials),
    ]);
    const wallet = await profileWallet(privy, person, credentials.appId);
    if (!wallet || !same(wallet, payer)) throw Error("Reopen your own wallet.");
}
