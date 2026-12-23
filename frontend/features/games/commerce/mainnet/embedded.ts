import type { NextApiRequest, NextApiResponse } from "next";
import type { CashoutQuote } from "./cashout";
import type { Payment } from "./terms";

export interface EmbeddedTempo {
    readonly address: string;
    addFunds?(signal: AbortSignal): Promise<void>;
    once(
        memo: string,
        signal: AbortSignal,
        beforeBroadcast?: (payment: Payment) => void,
        allow?: () => boolean
    ): Promise<Payment>;
    sendCashout(quote: CashoutQuote, signal: AbortSignal): Promise<Payment>;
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
    _disconnected: () => void
): Promise<EmbeddedTempo> {
    throw Error("unavailable");
}
export default function disabled(_req: NextApiRequest, res: NextApiResponse) {
    res.status(404).end();
}
