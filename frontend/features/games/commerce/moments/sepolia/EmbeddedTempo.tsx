// Host-only, loaded when a signed-in visitor asks to use the game wallet.
// No access key grants, session delegation, automatic provisioning or frame API.
import React, { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
    PrivyProvider,
    useAddFunds,
    useLogin,
    useSubscribeToJwtAuthWithFlag,
    usePrivy,
    useWallets,
    useCreateWallet,
} from "@privy-io/react-auth";
import { useSignTransaction } from "@privy-io/react-auth/tempo";
import { tempo } from "viem/chains";
import { nodeEnv } from "@env";
import {
    CHAIN,
    ORIGIN,
    OUSD,
    same,
    address,
    type Payment,
} from "../../mainnet/terms";
import type { CashoutQuote } from "../../mainnet/cashout";
import { isPreviewIssue, type PreviewIssue } from "../../mainnet/previewIssues";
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
    request:
        | { action: "verify"; token: string; previewLogin?: true }
        | { action: "session"; account: string; appId: string }
        | { action: "available"; previewLogin?: true }
): Promise<T> {
    guard(signal);
    const response = await fetch("/api/commerce/embedded", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-OC-Embedded": "1" },
        body: JSON.stringify(request),
        signal,
    });
    if (response.status === 409) throw Error("wallet-link");
    if (!response.ok && request.action !== "session" && request.previewLogin) {
        if (request.action === "available" && response.status === 403)
            throw Error("preview-account");
        const { issue } = (await response.json().catch(() => ({}))) ?? {};
        throw Error(isPreviewIssue(issue) ? issue : "preview-verify");
    }
    if (!response.ok) throw Error("account");
    const result: T = await response.json();
    guard(signal);
    if (
        !result?.appId ||
        result.account !== account ||
        (request.action !== "session" &&
            result.previewLogin !== request.previewLogin) ||
        (result.previewLogin &&
            (result.oncyberSession || result.method !== "wallet")) ||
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
    // Only the host's test link can opt in, before any JWT exchange. A
    // failed JWT exchange never triggers a different sign-in method.
    const previewLogin =
        new URLSearchParams(location.search).get("privyTest") === "1"
            ? true
            : undefined;
    const app = await attest<EmbeddedApp>(account, signal, {
        action: "available",
        previewLogin,
    });
    // Resolve account conflicts before mounting Privy. Its JWT hook treats
    // a missing token as a logout, including for an existing browser session.
    let exchange: Promise<string> | undefined;
    let expires = 0;
    function session() {
        if (!exchange || Date.now() >= expires) {
            expires = Date.now() + 45000;
            exchange = attest<EmbeddedApp & { jwt: string }>(account, signal, {
                action: "session",
                account,
                appId: app.appId,
            }).then((result) => {
                if (
                    !result.oncyberSession ||
                    result.appId !== app.appId ||
                    result.method !== app.method ||
                    !result.jwt
                )
                    throw Error("account");
                return result.jwt;
            });
        }
        return exchange;
    }
    if (app.oncyberSession) await session();
    guard(signal);
    return new Promise((resolve, reject) => {
        const element = document.createElement("div");
        document.body.append(element);
        const root = createRoot(element);
        let closed = false,
            connected = false,
            busy = false;
        let timer = setTimeout(dispose, 85000);
        let resumeSigner: (() => void) | undefined;
        const spent = new Set<string>();
        function dispose() {
            close("account");
        }
        function close(
            reason: "account" | "wallet-setup" | "wallet-link" | PreviewIssue
        ) {
            if (closed) return;
            closed = true;
            clearTimeout(timer);
            resumeSigner?.();
            resumeSigner = undefined;
            signal.removeEventListener("abort", dispose);
            queueMicrotask(() => {
                root.unmount();
                element.remove();
            });
            if (!connected) reject(Error(reason));
        }
        function lost() {
            if (closed) return;
            dispose();
            if (connected) disconnected();
        }
        signal.addEventListener("abort", dispose, { once: true });

        // Privy may ask more than once while its auth state settles.
        async function getExternalJwt() {
            if (closed || signal.aborted || !app.oncyberSession) return;
            try {
                const token = await session();
                if (!closed && !signal.aborted) return token;
            } catch {
                lost();
            }
        }

        function Session() {
            const { ready, authenticated, user, getAccessToken } = usePrivy();
            const subject = useRef<string>();
            const loggingIn = useRef(false);
            const { login } = useLogin({
                onError: () => {
                    if (loggingIn.current && !subject.current && !closed)
                        close("preview-cancelled");
                },
            });
            const { state: sync } = useSubscribeToJwtAuthWithFlag({
                enabled: !!app.oncyberSession,
                isAuthenticated: !!app.oncyberSession,
                getExternalJwt,
                onError: lost,
            });
            const { wallets, ready: loaded } = useWallets();
            const { createWallet } = useCreateWallet();
            const { signTransaction } = useSignTransaction();
            const { addFunds } = useAddFunds();
            const current = useRef({
                ready,
                authenticated,
                user,
                wallets,
                loaded,
                getAccessToken,
                signTransaction,
                addFunds,
            });
            current.current = {
                ready,
                authenticated,
                user,
                wallets,
                loaded,
                getAccessToken,
                signTransaction,
                addFunds,
            };
            const verified =
                useRef<Extract<EmbeddedIdentity, { needs: "ready" }>>();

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
                const result = await attest<EmbeddedIdentity>(account, abort, {
                    action: "verify",
                    token,
                    previewLogin: app.previewLogin,
                });
                live(abort);
                if (
                    result.appId !== app.appId ||
                    result.method !== app.method ||
                    result.oncyberSession !== app.oncyberSession ||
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

            // A new link can take a moment to reach the server. Retry only
            // the initial reads, never creation, signing or submission.
            async function initialIdentity(expectWallet: boolean) {
                if (!app.previewLogin) return identity(signal);
                for (let attempt = 0; ; attempt++) {
                    try {
                        const read = await identity(signal);
                        if (read.needs === "ready" || !expectWallet)
                            return read;
                        throw Error("preview-sync");
                    } catch (error) {
                        if (
                            attempt >= 2 ||
                            ![
                                "preview-sync",
                                "preview-proof",
                                "preview-migration",
                            ].includes(error?.message)
                        )
                            throw error;
                        // Once the server has seen a wallet, an empty read
                        // during sync or upgrade cannot authorize creation.
                        if (error?.message !== "preview-proof")
                            expectWallet = true;
                        await new Promise((done) =>
                            setTimeout(done, attempt ? 800 : 300)
                        );
                        live(signal);
                    }
                }
            }
            async function connect() {
                const linked = current.current.wallets.some(
                    (wallet) =>
                        wallet.linked && wallet.walletClientType === "privy"
                );
                let initial = await initialIdentity(linked);
                let created: string | undefined;
                if (initial.needs === "create") {
                    // Only an explicit commerce choice reaches this call.
                    // Never provision a second wallet on an uncertain response.
                    live(signal);
                    created = (await createWallet()).address;
                    if (!address(created)) throw Error("account");
                    initial = await initialIdentity(true);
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
                // After creation or JWT sync, useWallets can still have the
                // previous list. Give only the attested address time to appear.
                if (
                    !signer() &&
                    (created || app.oncyberSession || app.previewLogin)
                ) {
                    clearTimeout(timer);
                    timer = setTimeout(dispose, 5000);
                    await new Promise<void>((done) => {
                        resumeSigner = done;
                    });
                    resumeSigner = undefined;
                }
                live(signal);
                if (!signer()) throw Error("account");
                async function send(
                    request: string | CashoutQuote,
                    abort: AbortSignal,
                    beforeBroadcast?: (payment: Payment) => void
                ) {
                    live(abort);
                    if (busy || navigator.userActivation?.isActive === false)
                        throw Error("unavailable");
                    const transfer = embeddedTerms(owner, request);
                    const key = transfer.memo.toLowerCase();
                    if (spent.has(key)) throw Error("expired");
                    spent.add(key);
                    busy = true;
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
                            },
                            beforeBroadcast
                        );
                    } finally {
                        busy = false;
                    }
                }
                clearTimeout(timer);
                connected = true;
                resolve({
                    address: owner,
                    async addFunds(abort) {
                        live(abort);
                        if (busy || !navigator.userActivation?.isActive)
                            throw Error("unavailable");
                        busy = true;
                        try {
                            await recheck(abort);
                            live(abort);
                            if (!navigator.userActivation?.isActive)
                                throw Error("unavailable");
                            // Privy handles route selection and source approval.
                            // The verified destination never comes from the game.
                            abort.addEventListener("abort", lost, {
                                once: true,
                            });
                            try {
                                await current.current.addFunds({
                                    destination: {
                                        address: owner,
                                        chain: `eip155:${CHAIN}`,
                                        asset: OUSD,
                                    },
                                    fiat: { environment: "production" },
                                    crypto: {},
                                });
                            } catch {
                                // Unsupported routes and dismissal leave the
                                // manual OUSD deposit option available.
                                throw Error("funding");
                            } finally {
                                abort.removeEventListener("abort", lost);
                                // Even a completed funding flow isn't proof of
                                // settlement. The host reads the OUSD balance.
                                await recheck(abort);
                            }
                        } finally {
                            busy = false;
                        }
                    },
                    async once(memo, abort, beforeBroadcast) {
                        if (typeof memo !== "string") throw Error("invalid");
                        return send(memo, abort, beforeBroadcast);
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
                if (resumeSigner && signer()) resumeSigner();
                if (!ready || subject.current) return;
                if (app.oncyberSession && sync.status !== "done") {
                    if (
                        sync.status === "error" ||
                        sync.status === "not-enabled"
                    )
                        lost();
                    return;
                }
                if (!authenticated && app.previewLogin) {
                    if (loggingIn.current) return;
                    loggingIn.current = true;
                    try {
                        login({ loginMethods: ["wallet"] });
                    } catch {
                        close("preview-cancelled");
                    }
                    return;
                }
                if (!authenticated)
                    return close(
                        app.oncyberSession ? "account" : "wallet-setup"
                    );
                if (!user?.id && !app.previewLogin) return lost();
                if (!loaded || !user?.id) return;
                subject.current = user.id;
                void connect().catch((error) => {
                    if (
                        app.previewLogin &&
                        (isPreviewIssue(error?.message) ||
                            error?.message === "wallet-link")
                    )
                        close(error.message);
                    else lost();
                });
            }, [ready, authenticated, loaded, user?.id, wallets, sync.status]);
            return null;
        }
        root.render(
            <PrivyProvider
                appId={app.appId}
                config={{
                    loginMethods: app.previewLogin ? ["wallet"] : undefined,
                    supportedChains: [tempo],
                    defaultChain: tempo,
                    embeddedWallets: {
                        ethereum: { createOnLogin: "off" },
                        solana: { createOnLogin: "off" },
                        showWalletUIs: true,
                    },
                }}
            >
                <Session />
            </PrivyProvider>
        );
    });
}
