// For the verified Tempo source chain only. Account for the fee in
// microdollars. A USD gas estimate does not identify the payment token.
type Gas = {
    gas_asset?: unknown;
    base_amount?: unknown;
    amount?: unknown;
};

const scale = 1_000_000_000_000n;

export function tempoSwapGas(gas: Gas): bigint | "asset" | "scale" {
    const { gas_asset, base_amount, amount } = gas;
    const asset = typeof gas_asset === "string" && gas_asset.toUpperCase();
    if (asset !== "USD" && asset !== "OUSD" && asset !== "PATHUSD")
        return "asset";
    if (
        typeof base_amount !== "string" ||
        !/^(0|[1-9]\d{0,77})$/.test(base_amount) ||
        BigInt(base_amount) >= 1n << 256n
    )
        return "scale";
    const base = BigInt(base_amount);
    // TIP-20 amounts use six decimals. Preserve older token-only receipts.
    if (amount === undefined && asset !== "USD") return base;
    if (
        typeof amount !== "string" ||
        !/^(0|[1-9]\d{0,77})(\.\d{1,18})?$/.test(amount)
    )
        return "scale";
    const [whole, fraction = ""] = amount.split(".");
    const attodollars = BigInt(whole + fraction.padEnd(18, "0"));
    if (attodollars === base * scale) return base;
    // Tempo gas prices are in attodollars (TIP-1010). Only accept that
    // scale for native USD when the decimal and base amounts agree.
    if (asset === "USD" && attodollars === base)
        return (base + scale - 1n) / scale;
    return "scale";
}
