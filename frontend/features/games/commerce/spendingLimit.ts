// Host-only Tempo test allowances. Never widen the SDK's per-item price
// cap or let an iframe supply an approval amount.
const stops = [10, 25, 50, 100, 500, 1000, 2000, 10000];
export const maxAllowanceCents = stops[stops.length - 1];
export function spendingLimits(price: number) {
    // A single purchase never needs an allowance.
    return stops.filter((value) => value > price);
}
