import { builderOrigin } from "@features/games/commerce/mainnet/builderOrigin";
import { utils } from "ethers";
import { OUSD } from "@features/world-builder/credits";

export function checkoutOrigin() {
    return builderOrigin(process.env.WORLD_BUILDER_TEMPO_ORIGIN) || undefined;
}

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
    const origin = checkoutOrigin();
    if (!origin || process.env.WORLD_BUILDER_TEMPO_ENABLED !== "1") return;
    try {
        return {
            origin,
            recipient: walletAddress(
                process.env.WORLD_BUILDER_TEMPO_RECIPIENT || ""
            ),
        };
    } catch {
        return;
    }
}
