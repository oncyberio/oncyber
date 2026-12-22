// Replaces sdk/builder when this deployment has no configured checkout.
export function builderWallet() {
    throw new Error("Tempo checkout is unavailable.");
}
