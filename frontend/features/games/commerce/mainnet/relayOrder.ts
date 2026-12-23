import type { RouteRequest } from "./relayRoutes";
// Only used to reconcile pending deposits from the older Birdwatching build.
// New funding goes through the player's authenticated Privy wallet.
export const DEPOSITORY = "0x4cd00e387622c35bddb9b4c962c136462338bc31";

export type RelayQuote = Readonly<
    RouteRequest & {
        units: bigint;
        fee: bigint;
        expires: number;
        orderId: string;
        requestId: string;
    }
>;
