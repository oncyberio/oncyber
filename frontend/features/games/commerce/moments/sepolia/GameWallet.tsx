// Loaded only by the optional preview build, after an explicit wallet choice
// or to restore that same payer. Nothing here is exposed to the game frame.
import React, { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
    PrivyProvider,
    useAddFunds,
    useCreateWallet,
    useLogin,
    usePrivy,
    useSendTransaction,
    useWallets,
} from "@privy-io/react-auth";
import { tempoModerato } from "viem/chains";
import { nodeEnv } from "@env";
import { CheckoutError } from "../../checkout";
import {
    CHAIN,
    TOKEN,
    sandboxFunding,
    type EmbeddedPayer,
} from "../../privyFunding";
import { post } from "../live";
import type { Capability } from "./postcard";

type Identity = {
    account: string;
    needs: "link" | "create" | "ready";
    wallet?: string;
};

export function connectGameWallet(
    capability: Capability,
    restore: boolean,
    signal: AbortSignal,
    changed: () => void
): Promise<EmbeddedPayer> {
    const { account, method, appId } = capability;
    const unavailable = new CheckoutError(
        "Couldn’t verify your Privy game wallet. Check your sign-in and try again."
    );
    if (
        !nodeEnv.GAME_COMMERCE ||
        !nodeEnv.MOMENT_TRIAL ||
        !nodeEnv.GAME_PRIVY ||
        signal.aborted ||
        tempoModerato.id !== CHAIN
    )
        return Promise.reject(unavailable);
    return new Promise((resolve, reject) => {
        const element = document.createElement("div");
        document.body.append(element);
        const root = createRoot(element);
        let closed = false;
        let connected = false;
        const timeout = setTimeout(dispose, restore ? 15000 : 90000);
        function dispose() {
            if (closed) return;
            closed = true;
            clearTimeout(timeout);
            signal.removeEventListener("abort", dispose);
            queueMicrotask(() => {
                root.unmount();
                element.remove();
            });
            reject(unavailable);
        }
        signal.addEventListener("abort", dispose, { once: true });
        function assertLive() {
            if (closed || signal.aborted) throw unavailable;
        }

        function Session() {
            const { ready, authenticated, user, getAccessToken } = usePrivy();
            const { login } = useLogin({ onError: dispose });
            const { wallets, ready: loaded } = useWallets();
            const { createWallet } = useCreateWallet();
            const { sendTransaction } = useSendTransaction();
            const { addFunds } = useAddFunds();
            const started = useRef(false);
            const loggingIn = useRef(false);
            const session = useRef<string>();
            const current = useRef(wallets);
            current.current = wallets;
            const pending = useRef<() => void>();
            useEffect(() => {
                pending.current?.();
            }, [wallets, loaded]);
            const hasSigner = (address: string) =>
                current.current.some(
                    (w) =>
                        w.linked &&
                        w.walletClientType === "privy" &&
                        w.address.toLowerCase() === address.toLowerCase()
                );

            async function identify(registerTips = false) {
                assertLive();
                const token = await getAccessToken();
                assertLive();
                if (!token) throw unavailable;
                const result = await post<Identity>(
                    {
                        action: "game-wallet",
                        token,
                        ...(registerTips ? { registerTips: true } : {}),
                    },
                    signal
                );
                assertLive();
                if (result.account !== account) throw unavailable;
                return result;
            }
            async function connect() {
                let identity = await identify();
                if (!restore && identity.needs === "create") {
                    if (document.hidden) throw unavailable;
                    const created = await createWallet();
                    assertLive();
                    // Privy can resolve createWallet before useWallets publishes
                    // the new signer. Wait for that exact wallet, or cancellation.
                    if (!hasSigner(created.address)) {
                        await new Promise<void>((done) => {
                            pending.current = () => {
                                if (!hasSigner(created.address)) return;
                                pending.current = undefined;
                                done();
                            };
                        });
                    }
                    identity = await identify();
                    if (
                        identity.wallet?.toLowerCase() !==
                        created.address.toLowerCase()
                    )
                        throw unavailable;
                }
                const address = identity.wallet;
                if (
                    identity.needs !== "ready" ||
                    !address ||
                    address.toLowerCase() === account.toLowerCase()
                )
                    throw unavailable;
                // Require the attested embedded account on every owner operation.
                // A linked primary wallet is never a fallback signer or deposit target.
                async function verify() {
                    const next = await identify();
                    if (
                        next.needs !== "ready" ||
                        next.wallet !== address ||
                        !hasSigner(address)
                    )
                        throw unavailable;
                }
                if (!hasSigner(address)) throw unavailable;
                clearTimeout(timeout);
                connected = true;
                resolve({
                    address,
                    dispose,
                    async registerTips() {
                        await verify();
                        if (
                            document.hidden ||
                            (await identify(true)).wallet !== address
                        )
                            throw unavailable;
                    },
                    async send(data, consent) {
                        await verify();
                        if (consent?.aborted || document.hidden)
                            throw unavailable;
                        const sent = await sendTransaction(
                            {
                                to: TOKEN,
                                value: 0n,
                                data: data as `0x${string}`,
                                chainId: CHAIN,
                            },
                            {
                                address,
                                sponsor: false,
                                uiOptions: { showWalletUIs: false },
                            }
                        );
                        return sent.hash;
                    },
                    addFunds: nodeEnv.GAME_PRIVY_SANDBOX
                        ? async () => {
                              await verify();
                              if (document.hidden) throw unavailable;
                              try {
                                  // Dashboard-configured fiat methods only. Even a confirmed
                                  // onramp result is not a balance or a purchase receipt.
                                  await addFunds(sandboxFunding(address));
                              } catch {
                                  throw new CheckoutError(
                                      "Funding closed. Check your balance before trying again."
                                  );
                              }
                          }
                        : undefined,
                });
            }

            useEffect(() => {
                if (closed || !ready) return;
                if (
                    session.current &&
                    (!authenticated || session.current !== user?.id)
                ) {
                    dispose();
                    if (connected) changed();
                    return;
                }
                if (!authenticated) {
                    if (restore) return dispose();
                    if (!loggingIn.current) {
                        loggingIn.current = true;
                        login({ loginMethods: [method] });
                    }
                    return;
                }
                if (!user?.id || !loaded || started.current) return;
                started.current = true;
                session.current = user.id;
                void connect().catch(dispose);
            }, [ready, authenticated, user?.id, loaded]);
            return null;
        }
        root.render(
            <PrivyProvider
                appId={appId}
                config={{
                    loginMethods: [method],
                    supportedChains: [tempoModerato],
                    defaultChain: tempoModerato,
                    embeddedWallets: {
                        ethereum: { createOnLogin: "off" },
                        showWalletUIs: false,
                    },
                }}
            >
                <Session />
            </PrivyProvider>
        );
    });
}
