// The server implementation lives beside its isolated Privy dependencies.
export { default } from "@features/games/commerce/moments/sepolia/endpoint";

export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };
