import { creditHost } from "@features/games/commerce/mainnet/creditHost";
import { createHash } from "crypto";
import { depositDigest } from "@features/world-builder/credits";
import { utils } from "ethers";
import { OUSD } from "@features/world-builder/credits";

export function walletAddress(raw: string) {
    if (
        !/^0x[0-9a-fA-F]{40}$/.test(raw) ||
        !utils.isAddress(raw) ||
        /^0x0{40}$/.test(raw) ||
        raw.toLowerCase() === OUSD.toLowerCase()
    )
        throw new Error("Invalid wallet.");
    return utils.getAddress(raw);
}

export function checkoutTerms() {
    const origin = creditHost(process.env);
    const recipient = process.env.GRAY_DEPOSIT_ADDRESS?.trim().toLowerCase();
    if (
        !origin ||
        !recipient ||
        createHash("sha256").update(recipient).digest("hex") !== depositDigest
    )
        return;
    return {
        origin,
        recipient: walletAddress(recipient),
        rail: "base-usdc" as const,
    };
}
