import { isSolanaAddress } from "@utils/getAddrType";

export function solanaOwner(key?: string): boolean {
    return (
        typeof key === "string" &&
        key.length >= 32 &&
        key.length <= 44 &&
        key !== "1".repeat(32) &&
        isSolanaAddress(key)
    );
}
