// The server implementation lives beside its isolated Privy dependencies.
export { default } from "@features/games/commerce/moments/sepolia/embeddedEndpoint";

export const config = { api: { bodyParser: { sizeLimit: "12kb" } } };
