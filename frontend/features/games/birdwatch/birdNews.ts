import items from "../commerce/checkoutItems.json";
import { balanceText } from "../commerce/mainnet/display";
import type { BirdNews } from "../commerce/mainnet/visit";
import type { BirdPurchase } from "./purchase";
import { estimatedTotal } from "./session";

/** How a paid bird is going, in a few words. A receipt may not name it. */
export function birdStatus({ sighting, progress }: BirdPurchase) {
    if (!sighting) return "Checking a payment…";
    const { step } = progress();
    const paid = step === "confirming" || step === "collected";
    return `${paid ? "Confirming" : "Paying for"} ${sighting.name}…`;
}

/** What became of it, for somebody who has walked on. */
export function birdNews(purchase: BirdPurchase): BirdNews | undefined {
    const { review, sighting } = purchase;
    const { step, receipt } = purchase.progress();
    if (step === "collected") {
        const art = items.birds[sighting.bird];
        return {
            name: sighting.name,
            // The price on the button, which is what they agreed to.
            price: review && "$" + balanceText(estimatedTotal(review)),
            image: art && "/" + art.image,
        };
    }
    // Still on its way when nobody could look any longer: no news yet.
    if (step !== "ended" || receipt?.record.status === "pending") return;
    const converted = receipt?.step === "funding";
    const arrived = receipt?.record.status === "delivered";
    if (!sighting)
        return converted && !arrived
            ? "A payment didn’t arrive. Check your wallet."
            : undefined;
    return `${sighting.name} wasn’t collected. ${
        !receipt
            ? "Nothing was spent."
            : !converted
            ? "At most a network fee was spent."
            : arrived
            ? "The money is in your wallet for the next bird."
            : "Check your wallet before trying again."
    }`;
}
