// Photos from the shooting gallery in Luna Luna, sold and minted on Ethereum.
export { default } from "@features/games/commerce/photos/endpoint";

// A print is about a megabyte, and a payment can take a moment to show.
export const config = {
    api: { bodyParser: { sizeLimit: "4mb" } },
    maxDuration: 60,
};
