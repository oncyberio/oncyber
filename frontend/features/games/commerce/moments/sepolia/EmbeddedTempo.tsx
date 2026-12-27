// Host-only, loaded when a signed-in visitor asks to use the game wallet.
// No access key grants, session delegation, automatic provisioning or frame API.
import React, { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
    PrivyProvider,
    useAddFunds,
    useFundWallet,
    useSwap,
    useWalletActions,
    useSubscribeToJwtAuthWithFlag,
    usePrivy,
    useWallets,
    useCreateWallet,
} from "@privy-io/react-auth";
import { useSignTransaction } from "@privy-io/react-auth/tempo";
import { base, mainnet, tempo } from "viem/chains";
import { BASE_USDC, BASE_ID } from "@features/world-builder/credits";
import { nodeEnv } from "@env";
import {
    CHAIN,
    ORIGIN,
    OUSD,
    same,
    address,
    type Payment,
    type Sent,
} from "../../mainnet/terms";
import { requestWalletFunding } from "../../mainnet/walletFunding";
import {
    FOLLOW_UP,
    isPrivyFunding,
    swapTerms,
    type PrivyFunding,
    type SwapStatus,
} from "../../../birdwatch/privySwap";
import { readSwap, swapResult } from "./walletSwap";
import {
    isPreviewIssue,
    jwtIssue,
    type PreviewIssue,
} from "../../mainnet/previewIssues";
import type {
    BirdQuote,
    EmbeddedTempo,
    EmbeddedApp,
    EmbeddedIdentity,
} from "../../mainnet/embedded";
import {
    embeddedTerms,
    reachTempo,
    sendEmbedded,
    type PaymentRequest,
} from "./embeddedPayment";
import { birdPayments } from "./birdPayment";

function onCreditPage() {
    return (
        process.env.NEXT_PUBLIC_STUDIO_CREDIT_CHECKOUT === "1" &&
        window.top === window &&
        location.origin === ORIGIN &&
        location.pathname === "/checkout/credits"
    );
}
type SessionError = "account" | "wallet-setup" | "wallet-link" | PreviewIssue;

// How long the server's answer to "who is paying" covers the payment it was
// asked for. The wallet signs without a prompt, so a payment is on its way
// well within it. One that took longer asks again before it leaves.
const identityMs = 3000;

// A receipt alone can never authorize a signature. Only the same live
// checkout may complete one exact observation after the reviewed swap.
type BirdApproval = {
    bird: BirdQuote;
    funding: PrivyFunding;
    signal: AbortSignal;
    actionId: string;
    delivered: boolean;
};

// `grace` is for the observation that follows an approved swap. The swap
// itself only ever goes out while both prices hold.
function currentPair(bird: BirdQuote, funding: PrivyFunding, grace = 0) {
    const now = Math.floor(Date.now() / 1000) - grace;
    return (
        isPrivyFunding(funding, grace) &&
        funding.expires > now &&
        bird.expires > now &&
        same(bird.owner, funding.owner) &&
        Object.isFrozen(bird) &&
        Object.isFrozen(bird.sighting) &&
        bird.balance < bird.sighting.fee + bird.gas &&
        bird.balance + funding.output >= bird.sighting.fee + bird.gas
    );
}

function covered(funding: PrivyFunding, status: SwapStatus) {
    return (
        status.status === "pending" ||
        (status.status === "delivered" &&
            status.output >= funding.output &&
            status.gas !== undefined &&
            status.gas <= funding.fee)
    );
}

// Couldn't ask who is paying, as opposed to asked and told someone else. The
// payment stops either way. Only the second is a reason to end the session.
function unanswered(error: unknown) {
    const reason = error instanceof Error ? error.message : undefined;
    return (
        error instanceof TypeError ||
        ["unavailable", "preview-verify", "preview-provider"].includes(
            reason
        ) ||
        jwtIssue(error) === "preview-jwt-network"
    );
}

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

/** Whatever comes first: the answer, or the end of what it was asked for. */
function whileWanted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
        const over = () => reject(Error("unavailable"));
        if (signal.aborted) over();
        signal.addEventListener("abort", over);
        work.then(resolve, reject).finally(() =>
            signal.removeEventListener("abort", over)
        );
    });
}

async function attest<T extends EmbeddedApp>(
    account: string,
    signal: AbortSignal,
    request:
        | { action: "verify"; token: string }
        | { action: "session"; account: string; appId: string }
        | { action: "available" }
): Promise<T> {
    guard(signal);
    const ask = () =>
        fetch("/api/commerce/embedded", {
            method: "POST",
            mode: "same-origin",
            credentials: "same-origin",
            redirect: "error",
            cache: "no-store",
            headers: {
                "Content-Type": "application/json",
                "X-OC-Embedded": "1",
            },
            body: JSON.stringify(request),
            signal,
        });
    // A connection that was dropped says nothing about who is paying. The
    // server only answers questions here, so asking once more is safe.
    const response = await ask().catch((error) => {
        if (!(error instanceof TypeError)) throw error;
        guard(signal);
        return ask();
    });
    if (response.status === 409) throw Error("wallet-link");
    if (response.status === 404) throw Error("wallet-setup");
    if (!response.ok) {
        const { issue } = (await response.json().catch(() => ({}))) ?? {};
        throw Error(isPreviewIssue(issue) ? issue : "preview-verify");
    }
    const result: T = await response.json();
    guard(signal);
    if (
        result?.oncyberSession !== true ||
        typeof result.appId !== "string" ||
        !result.appId.trim()
    )
        throw Error(
            request.action === "available" ? "wallet-setup" : "account"
        );
    if (
        result.account !== account ||
        !["google", "wallet"].includes(result.method)
    )
        throw Error("account");
    return result;
}

// Which Privy app this account opens, asked while the visitor is still
// deciding. It only saves a wait: the session that follows goes through every
// check again, and has to name the same app and the same kind of login.
const earlyMs = 60_000;
let early: { account: string; at: number; app: Promise<EmbeddedApp> };

export function askEarly(account: string) {
    const asking = new AbortController();
    const timer = setTimeout(() => asking.abort(), 10_000);
    const app = attest<EmbeddedApp>(account, asking.signal, {
        action: "available",
    }).finally(() => clearTimeout(timer));
    app.catch(() => {});
    early = { account, at: performance.now(), app };
}

function takeEarly(account: string) {
    const answer = early;
    early = undefined;
    if (answer?.account === account && performance.now() - answer.at < earlyMs)
        return answer.app;
}

export async function connectEmbedded(
    account: string,
    signal: AbortSignal,
    disconnected: () => void,
    expectedWallet?: string
): Promise<EmbeddedTempo> {
    if (!account) throw Error("account");
    const available = () =>
        attest<EmbeddedApp>(account, signal, { action: "available" });
    const asked = takeEarly(account)?.catch(available) ?? available();
    const app = await asked.catch(async (error) => {
        // Signed in before this site could open wallets. Google can vouch
        // for them unseen; anyone else is asked once, where they are.
        if (error?.message !== "preview-login") throw error;
        const { confirmQuietly } = await import(
            "@features/auth/confirmAccount"
        );
        if (!(await confirmQuietly(account))) throw error;
        return available();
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
                    result.appId !== app.appId ||
                    result.method !== app.method ||
                    typeof result.jwt !== "string" ||
                    !result.jwt.trim()
                )
                    throw Error("account");
                return result.jwt;
            });
        }
        return exchange;
    }
    await session();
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
        function close(reason: SessionError) {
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
        function fail(reason: SessionError) {
            if (closed) return;
            close(reason);
            if (connected) disconnected();
        }
        function lost() {
            fail("account");
        }
        function failedCheck(error: unknown) {
            const reason = error instanceof Error ? error.message : undefined;
            fail(
                isPreviewIssue(reason) ||
                    reason === "wallet-link" ||
                    reason === "wallet-setup"
                    ? reason
                    : "account"
            );
        }
        signal.addEventListener("abort", dispose, { once: true });

        // Privy may ask more than once while its auth state settles.
        async function getExternalJwt() {
            if (closed || signal.aborted) return;
            try {
                const token = await session();
                if (!closed && !signal.aborted) return token;
            } catch (error) {
                failedCheck(error);
            }
        }

        function Session() {
            const { ready, authenticated, user, getAccessToken } = usePrivy();
            const subject = useRef<string>();
            const { state: sync } = useSubscribeToJwtAuthWithFlag({
                enabled: true,
                isAuthenticated: true,
                getExternalJwt,
                onError: (error) => fail(jwtIssue(error)),
            });
            const { wallets, ready: loaded } = useWallets();
            const { createWallet } = useCreateWallet();
            const { signTransaction } = useSignTransaction();
            const { addFunds } = useAddFunds();
            const { fundWallet } = useFundWallet();
            const { swap } = useSwap();
            const actions = useWalletActions();
            const current = useRef({
                ready,
                authenticated,
                user,
                wallets,
                loaded,
                getAccessToken,
                signTransaction,
                addFunds,
                fundWallet,
                swap,
                actions,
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
                fundWallet,
                swap,
                actions,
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
            function linkedWallets() {
                return current.current.wallets.filter(
                    (w) => w.linked && w.walletClientType === "privy"
                );
            }
            function signer() {
                const identity = verified.current;
                if (!identity || !current.current.loaded) return;
                const linked = linkedWallets();
                if (
                    linked.length === 1 &&
                    same(linked[0].address, identity.wallet)
                )
                    return linked[0];
            }
            async function identity(abort: AbortSignal) {
                live(abort);
                const token = await current.current.getAccessToken();
                live(abort);
                if (!token) throw Error("preview-session");
                const result = await attest<EmbeddedIdentity>(account, abort, {
                    action: "verify",
                    token,
                });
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
                } catch (error) {
                    if (!abort.aborted) {
                        if (unanswered(error)) throw Error("unavailable");
                        lost();
                    }
                    throw Error("account");
                }
            }

            // A new link can take a moment to reach the server. Retry only
            // the initial reads, never creation, signing or submission.
            async function initialIdentity(expectWallet: boolean) {
                for (let attempt = 0; ; attempt++) {
                    try {
                        const read = await identity(signal);
                        if (
                            read.needs === "ready" ||
                            (!expectWallet &&
                                current.current.loaded &&
                                !linkedWallets().length)
                        )
                            return read;
                        throw Error("preview-sync");
                    } catch (error) {
                        if (
                            attempt >= 2 ||
                            !["preview-sync", "preview-migration"].includes(
                                error?.message
                            )
                        )
                            throw error;
                        // Once the server has seen a wallet, an empty read
                        // during sync or upgrade cannot authorize creation.
                        expectWallet = true;
                        await new Promise((done) =>
                            setTimeout(done, attempt ? 800 : 300)
                        );
                        live(signal);
                    }
                }
            }
            async function connect() {
                let initial = await initialIdentity(linkedWallets().length > 0);
                let created: string | undefined;
                if (initial.needs === "create") {
                    if (expectedWallet !== undefined) throw Error("account");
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
                    (expectedWallet !== undefined &&
                        !same(initial.wallet, expectedWallet)) ||
                    same(initial.wallet, account) ||
                    (created && !same(created, initial.wallet))
                )
                    throw Error("account");
                verified.current = initial;
                const owner = initial.wallet;
                const walletId = initial.walletId;
                // After creation or JWT sync, useWallets can still have the
                // previous list. Give only the attested address time to appear.
                if (!signer()) {
                    clearTimeout(timer);
                    timer = setTimeout(() => fail("preview-sync"), 5000);
                    await new Promise<void>((done) => {
                        resumeSigner = done;
                    });
                    resumeSigner = undefined;
                }
                live(signal);
                if (!signer()) throw Error("account");
                const birds = birdPayments(owner);
                let issuedBird: BirdQuote;
                let approval: BirdApproval;
                function resetBird() {
                    issuedBird = undefined;
                    approval = undefined;
                }
                async function signNow(
                    transaction: Parameters<
                        typeof current.current.signTransaction
                    >[0]["transaction"],
                    expires: number,
                    permitted: () => void,
                    abort: AbortSignal
                ) {
                    permitted();
                    const wallet = signer();
                    if (!wallet) throw Error("account");
                    if (expires <= Math.floor(Date.now() / 1000))
                        throw Error("expired");
                    // A wallet that stalls must not keep the next payment
                    // waiting. What it signs after this one was called off
                    // is dropped here, never sent.
                    const { signedTransaction } = await whileWanted(
                        current.current.signTransaction({
                            transaction,
                            wallet,
                        }),
                        abort
                    );
                    permitted();
                    return signedTransaction;
                }
                async function send(
                    request: PaymentRequest,
                    abort: AbortSignal,
                    beforeBroadcast?: (payment: Payment) => void,
                    allow?: () => boolean,
                    hold?: () => Promise<void>
                ): Promise<Sent> {
                    const permitted = () => {
                        live(abort);
                        if (allow && allow() !== true) throw Error("expired");
                    };
                    permitted();
                    if (busy || navigator.userActivation?.isActive === false)
                        throw Error("unavailable");
                    resetBird();
                    const transfer = embeddedTerms(owner, request);
                    const expires = transfer.expires;
                    const key = transfer.memo.toLowerCase();
                    if (spent.has(key)) throw Error("expired");
                    spent.add(key);
                    busy = true;
                    try {
                        const check = () => {
                            permitted();
                            if (!signer()) throw Error("account");
                        };
                        // The limit, the person and the chain are asked at
                        // the same time. All three have to agree before the
                        // wallet signs anything.
                        const held = hold?.();
                        const asked = performance.now();
                        const identity = recheck(abort);
                        identity.catch(() => {});
                        const cleared = (async () => {
                            await held;
                            await identity;
                        })();
                        cleared.catch(() => {});
                        const sign: Parameters<typeof sendEmbedded>[2] = async (
                            transaction
                        ) => {
                            await cleared;
                            const raw = await signNow(
                                transaction,
                                expires,
                                permitted,
                                abort
                            );
                            // A changed identity during a slow signature
                            // must not result in a late broadcast.
                            if (performance.now() - asked > identityMs) {
                                await recheck(abort);
                                permitted();
                            }
                            return raw;
                        };
                        return await sendEmbedded(
                            transfer,
                            check,
                            sign,
                            beforeBroadcast,
                            cleared
                        );
                    } finally {
                        busy = false;
                    }
                }
                clearTimeout(timer);
                connected = true;
                resolve({
                    address: owner,
                    async fundFromWallet(abort, amount, source) {
                        live(abort);
                        if (busy || !navigator.userActivation?.isActive)
                            throw Error("unavailable");
                        resetBird();
                        busy = true;
                        try {
                            const submitted = await requestWalletFunding(
                                owner,
                                source,
                                amount,
                                () => live(abort),
                                () => recheck(abort)
                            );
                            live(abort);
                            return submitted;
                        } finally {
                            busy = false;
                        }
                    },
                    async addFunds(abort) {
                        live(abort);
                        if (busy || !navigator.userActivation?.isActive)
                            throw Error("unavailable");
                        resetBird();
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
                    // Unlike the check before a payment, this one can't end
                    // the session: a slow network here says nothing.
                    async prepare() {
                        if (closed || busy) return;
                        await Promise.allSettled([
                            identity(signal),
                            reachTempo(),
                        ]);
                    },
                    async once(memo, abort, beforeBroadcast, allow, hold) {
                        if (typeof memo !== "string") throw Error("invalid");
                        return send(memo, abort, beforeBroadcast, allow, hold);
                    },
                    async buyCredits(credits, abort, beforeBroadcast, allow) {
                        if (
                            typeof beforeBroadcast !== "function" ||
                            typeof allow !== "function"
                        )
                            throw Error("invalid");
                        const permitted = () => {
                            live(abort);
                            if (!onCreditPage() || !signer() || !allow())
                                throw Error("expired");
                        };
                        permitted();
                        if (
                            busy ||
                            !navigator.userActivation?.isActive ||
                            credits.rail !== "base-usdc" ||
                            spent.has(credits.id)
                        )
                            throw Error("unavailable");
                        resetBird();
                        spent.add(credits.id);
                        busy = true;
                        try {
                            const [{ payBase }] = await Promise.all([
                                import("./baseCredits"),
                                recheck(abort),
                            ]);
                            return await payBase(
                                credits,
                                owner,
                                abort,
                                permitted,
                                async (tx) => {
                                    await recheck(abort);
                                    const signed = await signNow(
                                        tx,
                                        Math.floor(credits.createdAt / 1000) +
                                            300,
                                        permitted,
                                        abort
                                    );
                                    await recheck(abort);
                                    return signed;
                                },
                                beforeBroadcast
                            );
                        } finally {
                            busy = false;
                        }
                    },
                    async addBaseFunds(asset, abort) {
                        live(abort);
                        if (
                            !onCreditPage() ||
                            busy ||
                            !navigator.userActivation?.isActive ||
                            !signer() ||
                            !["ETH", "USDC"].includes(asset)
                        )
                            throw Error("unavailable");
                        resetBird();
                        busy = true;
                        try {
                            await recheck(abort);
                            live(abort);
                            if (
                                !onCreditPage() ||
                                !signer() ||
                                !navigator.userActivation?.isActive
                            )
                                throw Error("account");
                            if (asset === "ETH") {
                                await current.current.fundWallet({
                                    address: owner,
                                    options: {
                                        chain: base,
                                        asset: "native-currency",
                                        amount: "0.00001",
                                    },
                                });
                            } else {
                                await current.current.addFunds({
                                    destination: {
                                        address: owner,
                                        chain: `eip155:${BASE_ID}`,
                                        asset: BASE_USDC,
                                    },
                                    fiat: { environment: "production" },
                                    crypto: {},
                                });
                            }
                            await recheck(abort);
                        } finally {
                            busy = false;
                        }
                    },
                    async photo(order, abort, beforeBroadcast, allow) {
                        if (
                            typeof beforeBroadcast !== "function" ||
                            typeof allow !== "function"
                        )
                            throw Error("invalid");
                        return send(
                            { photo: order },
                            abort,
                            beforeBroadcast,
                            allow
                        );
                    },
                    async swap(quote, abort, beforeSubmit, allow, observation) {
                        if (
                            !isPrivyFunding(quote) ||
                            !same(quote.owner, owner) ||
                            !same(quote.recipient, owner) ||
                            typeof beforeSubmit !== "function" ||
                            typeof allow !== "function"
                        )
                            throw Error("invalid");
                        if (busy || navigator.userActivation?.isActive !== true)
                            throw Error("unavailable");
                        if (
                            observation !== undefined &&
                            (!observation ||
                                observation !== issuedBird ||
                                !currentPair(observation, quote))
                        )
                            throw Error("invalid");
                        const { units, output, reference } = quote;
                        const key = "swap:" + reference.toLowerCase();
                        if (spent.has(key)) throw Error("expired");
                        const permitted = () => {
                            if (
                                allow() !== true ||
                                !isPrivyFunding(quote) ||
                                (observation &&
                                    !currentPair(observation, quote))
                            )
                                throw Error("expired");
                            live(abort);
                            if (!signer()) throw Error("account");
                        };
                        resetBird();
                        busy = true;
                        try {
                            permitted();
                            await recheck(abort);
                            permitted();
                            if (navigator.userActivation?.isActive !== true)
                                throw Error("unavailable");
                            const request = {
                                ...swapTerms(owner, units),
                                reference_id: reference,
                                nonce: reference,
                            };
                            // The SDK signs and submits in one operation. From
                            // here even a lost response may mean money moved.
                            // Journal synchronously, then only reconcile by ID
                            // or reference. Never submit the same quote twice.
                            spent.add(key);
                            const started = Date.now();
                            const journal: unknown = beforeSubmit();
                            if (
                                journal &&
                                typeof (journal as Promise<unknown>).then ===
                                    "function"
                            )
                                throw Error("storage");
                            permitted();
                            const action = await current.current.swap(
                                walletId,
                                request
                            );
                            // It is on its way. A window in front of this
                            // one, or a price that ran out meanwhile, takes
                            // nothing back. A closed checkout or another
                            // wallet does.
                            if (
                                closed ||
                                signal.aborted ||
                                abort.aborted ||
                                !signer()
                            )
                                throw Error("account");
                            const status = swapResult(action, walletId, {
                                owner,
                                units,
                                output,
                                reference,
                                started,
                            });
                            if (
                                observation &&
                                allow() === true &&
                                covered(quote, status)
                            )
                                approval = {
                                    bird: observation,
                                    funding: quote,
                                    signal: abort,
                                    actionId: action.id,
                                    delivered: false,
                                };
                            return action.id;
                        } finally {
                            busy = false;
                        }
                    },
                    async swapStatus(receipt, abort) {
                        if (busy) throw Error("unavailable");
                        // Never restore an interrupted checkout from a
                        // receipt, a reference search or another attempt.
                        const attempt = approval;
                        const row = { ...receipt };
                        if (!same(row.owner, owner)) throw Error("account");
                        const active = () => {
                            live(abort);
                            if (!signer()) throw Error("account");
                        };
                        active();
                        approval = undefined;
                        busy = true;
                        let result: SwapStatus;
                        try {
                            await recheck(abort);
                            result = await readSwap(
                                current.current.actions,
                                walletId,
                                owner,
                                row,
                                active
                            );
                            active();
                        } catch (error) {
                            // A look that didn't get through says nothing
                            // about the swap. The next one can still find
                            // what was approved. An answer that doesn't fit
                            // it ends it.
                            if (
                                attempt?.signal === abort &&
                                !abort.aborted &&
                                !closed &&
                                error?.message !== "unconfirmed" &&
                                error?.message !== "account"
                            )
                                approval = attempt;
                            throw error;
                        } finally {
                            busy = false;
                        }
                        if (
                            attempt &&
                            attempt.signal === abort &&
                            attempt.actionId === row.actionId &&
                            attempt.funding.reference === row.reference &&
                            attempt.funding.units === row.units &&
                            attempt.funding.output === row.output &&
                            currentPair(
                                attempt.bird,
                                attempt.funding,
                                FOLLOW_UP
                            ) &&
                            covered(attempt.funding, result)
                        )
                            approval = {
                                ...attempt,
                                delivered: result.status === "delivered",
                            };
                        return result;
                    },
                    async birdQuote(sighting, abort) {
                        live(abort);
                        if (busy || !signer()) throw Error("unavailable");
                        resetBird();
                        busy = true;
                        try {
                            await recheck(abort);
                            const quote = await birds.quote(sighting, abort);
                            live(abort);
                            if (!signer()) throw Error("account");
                            issuedBird = quote;
                            return quote;
                        } finally {
                            busy = false;
                        }
                    },
                    async observe(
                        quote,
                        abort,
                        beforeBroadcast,
                        allow,
                        approvedSwap
                    ) {
                        if (busy) throw Error("unavailable");
                        const attempt = approval;
                        resetBird();
                        if (
                            !same(owner, quote?.owner) ||
                            typeof allow !== "function" ||
                            typeof beforeBroadcast !== "function"
                        )
                            throw Error("invalid");
                        if (approvedSwap !== undefined) {
                            if (
                                !attempt?.delivered ||
                                attempt.signal !== abort ||
                                attempt.bird !== quote ||
                                attempt.funding !== approvedSwap
                            )
                                throw Error("unavailable");
                        } else if (navigator.userActivation?.isActive !== true)
                            throw Error("unavailable");
                        const until =
                            quote.expires + (approvedSwap ? FOLLOW_UP : 0);
                        const check = () => {
                            live(abort);
                            if (!signer()) throw Error("account");
                            if (
                                allow() !== true ||
                                (approvedSwap &&
                                    !currentPair(
                                        quote,
                                        approvedSwap,
                                        FOLLOW_UP
                                    ))
                            )
                                throw Error("expired");
                        };
                        busy = true;
                        try {
                            check();
                            return await birds.observe(
                                quote,
                                abort,
                                check,
                                (transaction) =>
                                    signNow(transaction, until, check, abort),
                                beforeBroadcast,
                                () => recheck(abort),
                                until
                            );
                        } finally {
                            busy = false;
                        }
                    },
                    async sendCashout(quote, abort) {
                        if (!quote || typeof quote !== "object")
                            throw Error("invalid");
                        const { address, transaction } = await send(
                            quote,
                            abort
                        );
                        return { address, transaction };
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
                if (sync.status === "error") return fail(jwtIssue(sync.error));
                if (sync.status === "not-enabled")
                    return fail("preview-jwt-disabled");
                if (resumeSigner && signer()) resumeSigner();
                if (!ready || subject.current || sync.status !== "done") return;
                if (!authenticated || !user?.id) return fail("preview-session");
                if (!loaded) return;
                subject.current = user.id;
                void connect().catch(failedCheck);
            }, [ready, authenticated, loaded, user?.id, wallets, sync.status]);
            return null;
        }
        root.render(
            <PrivyProvider
                appId={app.appId}
                config={{
                    supportedChains: onCreditPage()
                        ? [tempo, mainnet, base]
                        : [tempo, mainnet],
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
