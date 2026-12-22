// Host-only, loaded after the signed-in visitor explicitly chooses Privy.
// No access key grants, session delegation, automatic provisioning or frame API.
import React, { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
    PrivyProvider,
    useLogin,
    usePrivy,
    useWallets,
    useCreateWallet,
} from "@privy-io/react-auth";
import { useSignTransaction } from "@privy-io/react-auth/tempo";
import { tempo } from "viem/chains";
import { nodeEnv } from "@env";
import { CHAIN, ORIGIN, same, address } from "../../mainnet/terms";
import type { CashoutQuote } from "../../mainnet/cashout";
import type {
    EmbeddedTempo,
    EmbeddedApp,
    EmbeddedIdentity,
} from "../../mainnet/embedded";
import { embeddedTerms, sendEmbedded } from "./embeddedPayment";

function guard(signal: AbortSignal) {
    if (
        !nodeEnv.TEMPO_MAINNET ||
        !nodeEnv.TEMPO_EMBEDDED ||
        tempo.id !== CHAIN ||
        signal.aborted ||
        window !== window.top ||
        location.origin !== ORIGIN ||
        document.hidden
    )
        throw Error("unavailable");
}

async function attest<T extends EmbeddedApp>(
    account: string,
    signal: AbortSignal,
    token?: string
): Promise<T> {
    guard(signal);
    const response = await fetch("/api/commerce/embedded", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-OC-Embedded": "1" },
        body: JSON.stringify(
            token ? { action: "verify", token } : { action: "available" }
        ),
        signal,
    });
    if (!response.ok) throw Error("account");
    const result: T = await response.json();
    guard(signal);
    if (
        !result?.appId ||
        result.account !== account ||
        !["google", "wallet"].includes(result.method)
    )
        throw Error("account");
    return result;
}

export async function connectEmbedded(
    account: string,
    signal: AbortSignal,
    disconnected: () => void
): Promise<EmbeddedTempo> {
    if (!account) throw Error("account");
    const app = await attest<EmbeddedApp>(account, signal);
    guard(signal);
    return new Promise((resolve, reject) => {
        const element = document.createElement("div");
        document.body.append(element);
        const root = createRoot(element);
        let closed = false,
            connected = false,
            sending = false;
        const timer = setTimeout(dispose, 85000);
        const spent = new Set<string>();
        function dispose() {
            if (closed) return;
            closed = true;
            clearTimeout(timer);
            signal.removeEventListener("abort", dispose);
            queueMicrotask(() => {
                root.unmount();
                element.remove();
            });
            if (!connected) reject(Error("account"));
        }
        function lost() {
            if (closed) return;
            dispose();
            if (connected) disconnected();
        }
        signal.addEventListener("abort", dispose, { once: true });

        function Session() {
            const { ready, authenticated, user, getAccessToken } = usePrivy();
            const { login } = useLogin({ onError: lost });
            const { wallets, ready: loaded } = useWallets();
            const { createWallet } = useCreateWallet();
            const { signTransaction } = useSignTransaction();
            const current = useRef({
                ready,
                authenticated,
                user,
                wallets,
                loaded,
                getAccessToken,
                signTransaction,
            });
            current.current = {
                ready,
                authenticated,
                user,
                wallets,
                loaded,
                getAccessToken,
                signTransaction,
            };
            const loggingIn = useRef(false);
            const subject = useRef<string>();
            const verified =
                useRef<Extract<EmbeddedIdentity, { needs: "ready" }>>();
            const waiting = useRef<() => void>();

            function live(abort: AbortSignal) {
                guard(abort);
                if (
                    closed ||
                    signal.aborted ||
                    !current.current.authenticated ||
                    !subject.current ||
                    current.current.user?.id !== subject.current
                )
                    throw Error("account");
            }
            function signer() {
                const identity = verified.current;
                if (!identity || !current.current.loaded) return;
                return current.current.wallets.find(
                    (w) =>
                        w.linked &&
                        w.walletClientType === "privy" &&
                        same(w.address, identity.wallet)
                );
            }
            async function identity(abort: AbortSignal) {
                live(abort);
                const token = await current.current.getAccessToken();
                live(abort);
                if (!token) throw Error("account");
                const result = await attest<EmbeddedIdentity>(
                    account,
                    abort,
                    token
                );
                live(abort);
                if (
                    result.appId !== app.appId ||
                    result.method !== app.method ||
                    result.subject !== subject.current
                )
                    throw Error("account");
                return result;
            }
            async function recheck(abort: AbortSignal) {
                const bound = verified.current;
                try {
                    const next = await identity(abort);
                    if (
                        !bound ||
                        next.needs !== "ready" ||
                        next.walletId !== bound.walletId ||
                        !same(next.wallet, bound.wallet) ||
                        !signer()
                    )
                        throw Error("account");
                } catch {
                    if (!abort.aborted) lost();
                    throw Error("account");
                }
            }

            async function connect() {
                let initial = await identity(signal);
                let created: string | undefined;
                if (initial.needs === "create") {
                    // Only an explicit commerce choice reaches this call.
                    // Never provision a second wallet on an uncertain response.
                    live(signal);
                    created = (await createWallet()).address;
                    if (!address(created)) throw Error("account");
                    initial = await identity(signal);
                }
                if (
                    initial.needs !== "ready" ||
                    !initial.walletId ||
                    !address(initial.wallet) ||
                    same(initial.wallet, account) ||
                    (created && !same(created, initial.wallet))
                )
                    throw Error("account");
                verified.current = initial;
                const owner = initial.wallet;
                // A freshly created signer can publish through useWallets a
                // render after createWallet resolves. Wait only for that address.
                if (!signer() && created)
                    await new Promise<void>((done) => {
                        waiting.current = () => {
                            if (!signer()) return;
                            waiting.current = undefined;
                            done();
                        };
                    });
                live(signal);
                if (!signer()) throw Error("account");
                async function send(
                    request: string | CashoutQuote,
                    abort: AbortSignal
                ) {
                    live(abort);
                    if (sending || navigator.userActivation?.isActive === false)
                        throw Error("unavailable");
                    const transfer = embeddedTerms(owner, request);
                    const key = transfer.memo.toLowerCase();
                    if (spent.has(key)) throw Error("expired");
                    spent.add(key);
                    sending = true;
                    try {
                        return await sendEmbedded(
                            transfer,
                            () => {
                                live(abort);
                                if (!signer()) throw Error("account");
                            },
                            async (transaction) => {
                                await recheck(abort);
                                const wallet = signer();
                                if (!wallet) throw Error("account");
                                if (
                                    transfer.expires <=
                                    Math.floor(Date.now() / 1000)
                                )
                                    throw Error("expired");
                                const { signedTransaction } =
                                    await current.current.signTransaction({
                                        transaction,
                                        wallet,
                                    });
                                // Abort, expiry or a changed identity during a signing
                                // prompt must not result in a late broadcast.
                                await recheck(abort);
                                return signedTransaction;
                            }
                        );
                    } finally {
                        sending = false;
                    }
                }
                clearTimeout(timer);
                connected = true;
                resolve({
                    address: owner,
                    async once(memo, abort) {
                        if (typeof memo !== "string") throw Error("invalid");
                        return send(memo, abort);
                    },
                    async sendCashout(quote, abort) {
                        if (!quote || typeof quote !== "object")
                            throw Error("invalid");
                        return send(quote, abort);
                    },
                    dispose,
                });
            }
            useEffect(() => {
                if (closed) return;
                if (
                    subject.current &&
                    (!authenticated ||
                        user?.id !== subject.current ||
                        (connected && !signer()))
                )
                    return lost();
                waiting.current?.();
                if (!ready || subject.current) return;
                if (!authenticated) {
                    if (loggingIn.current) return;
                    loggingIn.current = true;
                    try {
                        login({ loginMethods: [app.method] });
                    } catch {
                        lost();
                    }
                    return;
                }
                if (!loaded || !user?.id) return;
                subject.current = user.id;
                void connect().catch(lost);
            }, [ready, authenticated, loaded, user?.id, wallets]);
            return null;
        }
        root.render(
            <PrivyProvider
                appId={app.appId}
                config={{
                    loginMethods: [app.method],
                    supportedChains: [tempo],
                    defaultChain: tempo,
                    embeddedWallets: {
                        ethereum: { createOnLogin: "off" },
                        showWalletUIs: true,
                    },
                }}
            >
                <Session />
            </PrivyProvider>
        );
    });
}
