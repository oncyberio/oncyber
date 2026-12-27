import type { NextApiRequest, NextApiResponse } from "next";
import type { CashoutQuote } from "./cashout";
import type { Payment, Sent } from "./terms";
import type {
    PrivyFunding,
    SwapReceipt,
    SwapStatus,
} from "../../birdwatch/privySwap";
import type { Sighting } from "../../birdwatch/birds";

export type BirdQuote = Readonly<{
    owner: string;
    sighting: Sighting;
    balance: bigint;
    // Maximum network fee in wei, excluding the observation price.
    gas: bigint;
    expires: number;
}>;

export interface EmbeddedTempo {
    readonly address: string;
    addFunds?(signal: AbortSignal): Promise<void>;
    addBaseFunds?(asset: "USDC" | "ETH", signal: AbortSignal): Promise<void>;
    fundFromWallet?(
        signal: AbortSignal,
        amount: string,
        sourceAddress: string
    ): Promise<string>;
    /**
     * Someone is at the counter. Wakes the server, the wallet's session and
     * the chain's connection with reads alone, so the first purchase is as
     * quick as the next. Its outcome means nothing.
     */
    prepare?(): Promise<unknown>;
    /**
     * `hold` sets the spending limit aside. It runs beside the other checks
     * and has to end well before the wallet signs.
     */
    once(
        memo: string,
        signal: AbortSignal,
        beforeBroadcast?: (payment: Payment) => void,
        allow?: () => boolean,
        hold?: () => Promise<void>
    ): Promise<Sent>;
    /**
     * Pays for one photo, once. Its order is all that can be said here. The
     * price and who is paid are fixed where the payment is made.
     */
    photo?(
        order: string,
        signal: AbortSignal,
        beforeBroadcast: (payment: Payment) => void,
        allow: () => boolean
    ): Promise<Sent>;
    /** A first-party creator pack. No game or postMessage bridge exposes this. */
    buyCredits?(
        order: import("@features/world-builder/credits").CreditOrder,
        signal: AbortSignal,
        beforeBroadcast: (payment: Payment) => void,
        allow: () => boolean
    ): Promise<Sent>;
    sendCashout(quote: CashoutQuote, signal: AbortSignal): Promise<Payment>;
    swap?(
        quote: PrivyFunding,
        signal: AbortSignal,
        beforeSubmit: () => void,
        allow: () => boolean,
        observation?: BirdQuote
    ): Promise<string>;
    swapStatus?(receipt: SwapReceipt, signal: AbortSignal): Promise<SwapStatus>;
    birdQuote?(sighting: Sighting, signal: AbortSignal): Promise<BirdQuote>;
    observe?(
        quote: BirdQuote,
        signal: AbortSignal,
        beforeBroadcast: (payment: Payment) => void,
        allow: () => boolean,
        approvedSwap?: PrivyFunding
    ): Promise<Payment>;
    dispose(): void;
}

export type EmbeddedApp = {
    account: string;
    appId: string;
    method: "google" | "wallet";
    oncyberSession?: boolean;
};
export type EmbeddedIdentity = EmbeddedApp & { subject: string } & (
        | { needs: "create" }
        | { needs: "ready"; wallet: string; walletId: string }
    );

// Build-time replacements keep Privy out of unconfigured deployments.
export async function connectEmbedded(
    _account: string,
    _signal: AbortSignal,
    _disconnected: () => void,
    _expectedWallet?: string
): Promise<EmbeddedTempo> {
    throw Error("unavailable");
}
export default function disabled(_req: NextApiRequest, res: NextApiResponse) {
    res.status(404).end();
}
