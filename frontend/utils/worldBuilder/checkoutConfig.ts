import { creditHost } from "@features/games/commerce/mainnet/creditHost";
import { RECIPIENT } from "@features/games/commerce/mainnet/terms";
import { utils } from "ethers";
import { OUSD } from "@features/world-builder/credits";

export function walletAddress(raw: string) {
    if (
        !/^0x[0-9a-fA-F]{40}$/.test(raw) ||
        !utils.isAddress(raw) ||
        /^0x0{40}$/.test(raw) ||
        raw.toLowerCase() === OUSD.toLowerCase()
    )
        throw new Error("Invalid Tempo wallet.");
    return utils.getAddress(raw);
}

export function checkoutTerms() {
    const origin = creditHost(process.env);
    return origin ? { origin, recipient: walletAddress(RECIPIENT) } : undefined;
}
