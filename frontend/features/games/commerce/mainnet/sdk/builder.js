// One-payment client adapted from dev-commerce's mainnet/sdk/index.js.
// Use the same isolated accounts package and public callback registration.
// No saved session, delegated signer or allowance in the builder.
import { Accounts, Store } from "accounts/lite";
import { dialog } from "accounts/plugins/dialog";
import { funding } from "accounts/plugins/funding";

export function builderWallet(origin, chain, token) {
    const direct = Accounts.create({
        clientId: origin + "/tempo-client.json",
        redirectUri: origin + "/",
        chain,
        scope: "",
        accessKey: false,
        store: Store.memory(),
        plugins: [dialog({ mode: "popup" }), funding()],
    });
    return {
        connect: (signal) =>
            direct.dialog.signIn({
                mode: "popup",
                accessKey: false,
                signal,
                challenge:
                    "Show my Tempo address on " +
                    origin +
                    ". No payment or spending permission. Request " +
                    crypto.randomUUID(),
            }),
        fund: (address, amount, signal) =>
            direct.funding.open({
                mode: "popup",
                address,
                chainId: chain,
                amount,
                token,
                signal,
            }),
        pay: (account, to, amount, memo, signal) =>
            direct.pay({
                account,
                chainId: chain,
                token,
                amount,
                to,
                note: "Oncyber · World builder AI credits",
                memo,
                mode: "popup",
                signal,
            }),
    };
}
