import { decimalAmount, MAX_DRINK_FEE, PRICE } from "./terms";

// Round only the summary. A purchase, transfer review, budget check or
// receipt always uses the original integer number of OUSD base units.
export function balanceText(units: bigint) {
    const cents = (units + 5000n) / 10000n;
    const whole = (cents / 100n).toLocaleString("en-US");
    return whole + "." + (cents % 100n).toString().padStart(2, "0");
}

export function feeText(units?: bigint) {
    if (!units || units < 0n) return;
    if (units < 1000n) return "<0.1¢";
    const tenths = (units + 500n) / 1000n;
    return "−" + tenths / 10n + "." + (tenths % 10n) + "¢";
}

// One cent is 10,000 OUSD base units. Display the exact remaining limit.
export function cents(units: bigint) {
    const fraction = (units % 10000n)
        .toString()
        .padStart(4, "0")
        .replace(/0+$/, "");
    return (units / 10000n).toString() + (fraction ? "." + fraction : "") + "¢";
}

// Preserve fractional cents in a reviewed cap or an exact wallet remainder.
export function budgetText(units: bigint) {
    return units < 1_000_000n
        ? cents(units)
        : "$" + decimalAmount(units).replace(/\.00$/, "");
}

// A running remainder is a summary. Keep the authorized cap exact.
export function remainingText(units: bigint) {
    if (units > 0n && units < 50n) return "<0.01¢";
    const rounded = ((units + 50n) / 100n) * 100n;
    return rounded < 1_000_000n ? cents(rounded) : "$" + balanceText(units);
}

// Count only drinks the allowance can cover even at the fee ceiling.
// This is a limit, independent of the funds held in the wallet.
export function drinks(limit: bigint) {
    const count = limit / (PRICE + MAX_DRINK_FEE);
    return count === 1n ? "1 drink" : count > 1n ? count + " drinks" : "";
}
