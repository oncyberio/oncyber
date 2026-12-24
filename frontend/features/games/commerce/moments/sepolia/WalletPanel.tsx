import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
    PrivyProvider,
    usePrivy,
    useSendTransaction,
    useWallets,
    useCreateWallet,
} from "@privy-io/react-auth";
import { sepolia } from "viem/chains";
import { css } from "../panel";
import { post } from "../live";
import {
    chainId,
    priceFor,
    creator,
    oncyber,
    validCid,
    type Capability,
    type Offer,
    type Card,
} from "./postcard";
import { checkedPayment, sendParent, eth, type Quote } from "./payment";
import type { deliveryFor } from "./identity";
import type { Starter } from "./starter";

type Props = {
    capability: Capability;
    offer: Offer;
    canvas: HTMLCanvasElement;
    close: () => void;
    signal: AbortSignal;
};
type Delivery = ReturnType<typeof deliveryFor> & { starter?: Starter };
type Status = {
    state: "submitting" | "sent" | "confirmed" | "pending" | "failed" | "ready";
    hash?: string;
};
function Controls({ capability, offer, canvas, close, signal }: Props) {
    const {
        ready,
        authenticated,
        login,
        getAccessToken,
        logout,
        linkWallet,
        user,
    } = usePrivy();
    const { createWallet } = useCreateWallet();
    const { sendTransaction } = useSendTransaction();
    const { wallets } = useWallets();
    const [quote, setQuote] = useState<Quote>();
    const [delivery, setDelivery] = useState<Delivery>();
    const [card, setCard] = useState<Card>();
    const [status, setStatus] = useState<Status>();
    const [error, setError] = useState("");
    const [progress, setProgress] = useState("");
    const locked = useRef(false);
    const photo = useRef<HTMLDivElement>(null);
    const { contract, method } = capability;
    useEffect(() => {
        photo.current?.append(canvas);
        return () => canvas.remove();
    }, [canvas]);
    useEffect(() => {
        setDelivery(undefined);
        setCard(undefined);
        setQuote(undefined);
        setStatus(undefined);
        setError("");
    }, [user?.id]);
    async function request<T>(
        action: string,
        body: Record<string, unknown> = {}
    ) {
        const token = await getAccessToken();
        if (!token || signal.aborted) throw Error("No session");
        return post<T>({ action, token, ...body }, signal);
    }
    async function run(label: string, fn: () => Promise<void>) {
        if (locked.current || signal.aborted) return;
        locked.current = true;
        setProgress(label);
        setError("");
        try {
            await fn();
        } catch {
            if (!signal.aborted)
                setError(
                    "Couldn’t confirm. Check the connected wallet, Sepolia balance and quote expiry before retrying."
                );
        } finally {
            locked.current = false;
            setProgress("");
        }
    }
    function verify() {
        return run("Verifying…", async () =>
            setDelivery(await request<Delivery>("verify"))
        );
    }
    const funding = delivery?.starter;
    function topUp() {
        if (
            delivery?.needs !== "ready" ||
            funding?.state !== "eligible" ||
            !funding.amount ||
            card
        )
            return;
        const { wallet, recipient } = delivery;
        return run("Requesting test ETH…", async () => {
            const starter = await request<Starter>("starter", {
                consent: true,
                wallet,
                recipient,
                amount: funding.amount,
            });
            setDelivery({ ...delivery, starter });
        });
    }
    function publish() {
        if (delivery?.needs !== "ready") return;
        return run("Publishing…", async () => {
            const { wallet, recipient } = delivery;
            const png = canvas.toDataURL("image/png").split(",")[1];
            const result = await request<{ card: Card; rate: string }>(
                "publish",
                {
                    ...offer,
                    consent: true,
                    wallet,
                    recipient,
                    png,
                }
            );
            const c = result.card;
            if (
                c.priceWei !== priceFor(result.rate) ||
                c.wallet !== wallet ||
                c.recipient !== recipient ||
                c.score !== offer.score ||
                c.cans !== offer.cans ||
                !c.uri.startsWith("ipfs://") ||
                !validCid(c.uri.slice(7))
            )
                throw Error("Changed print");
            setCard(c);
        });
    }
    function review() {
        if (!card) return;
        return run("Estimating gas…", async () => {
            const reply = await request<Quote>("review", { nonce: card.nonce });
            checkedPayment(capability, card, reply);
            setQuote(reply);
        });
    }
    function collect() {
        if (!card || !quote || status) return;
        return run("Confirm in your wallet…", async () => {
            const route = await request<Delivery>("verify");
            if (
                route.needs !== "ready" ||
                route.wallet !== card.wallet ||
                route.recipient !== card.recipient ||
                signal.aborted
            )
                throw Error("Delivery changed");
            const payer = wallets.find(
                (w) => w.address.toLowerCase() === card.recipient && w.linked
            );
            if (!payer) throw Error("Connect your payer wallet");
            let hash: unknown;
            if (card.recipient === card.wallet) {
                if (payer.walletClientType !== "privy")
                    throw Error("Wrong wallet");
                const payment = checkedPayment(capability, card, quote);
                const result = await sendTransaction(payment, {
                    address: card.wallet,
                    sponsor: false,
                    uiOptions: {
                        showWalletUIs: true,
                        description:
                            "Luna Luna · $2 equivalent in Sepolia ETH plus network gas",
                    },
                });
                hash = result.hash;
            } else {
                if (payer.walletClientType === "privy")
                    throw Error("Wrong parent");
                if (payer.chainId !== "eip155:11155111")
                    await payer.switchChain(chainId);
                const provider = await payer.getEthereumProvider();
                hash = await sendParent(
                    provider,
                    checkedPayment(capability, card, quote),
                    signal
                );
            }
            if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash)) {
                setStatus({ state: "submitting" });
                throw Error("Unknown status");
            }
            setStatus({ state: "pending", hash });
        });
    }
    function refresh() {
        if (!status?.hash || !card) return;
        return run("Checking…", async () => {
            const next = await request<Status>("status", {
                nonce: card.nonce,
                hash: status.hash,
            });
            if (next.hash !== status.hash) throw Error("Changed receipt");
            setStatus(next);
        });
    }
    const disabled = !ready || !!progress;
    const button = (text: string, click: () => void) => (
        <button className="primary" disabled={disabled} onClick={click}>
            {progress || text}
        </button>
    );
    const action = !authenticated
        ? button(
              method === "google"
                  ? "Continue with Google"
                  : "Verify with wallet",
              () => login()
          )
        : !delivery
        ? button("Check delivery", verify)
        : delivery.needs === "link"
        ? button("Link parent wallet", () => {
              linkWallet();
              setDelivery(undefined);
          })
        : delivery.needs === "create"
        ? button("Create my Privy wallet", () =>
              run("Creating…", async () => {
                  await createWallet();
                  setDelivery(undefined);
              })
          )
        : !card && funding && funding.state !== "funded"
        ? funding.state === "eligible"
            ? button("Get test ETH", topUp)
            : button("Check balance", verify)
        : !card
        ? button("Publish photo to IPFS", publish)
        : !quote
        ? button("Review gas", review)
        : !status
        ? button("Pay & mint", collect)
        : !status.hash ||
          status.state === "confirmed" ||
          status.state === "failed"
        ? button("Back to gallery", close)
        : button("Check transaction", refresh);
    return (
        <dialog
            open
            className="oc-moment"
            aria-label="Collect your Moment"
            onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Escape") close();
            }}
        >
            <style>
                {css +
                    "dialog.oc-moment[open] { z-index: 1000; } .oc-moment code { overflow-wrap: anywhere; } .oc-moment button:disabled { opacity: .62; }"}
            </style>
            <header>
                <h2>Collect your Moment</h2>
                <button
                    className="icon"
                    autoFocus
                    aria-label="Back to gallery"
                    onClick={close}
                >
                    ×
                </button>
            </header>
            <div className="body">
                <div ref={photo} />
                <section>
                    <h3>Schießbude · Luna Luna</h3>
                    <strong>
                        {offer.score.toLocaleString("en-US")} pts · {offer.cans}{" "}
                        cans
                    </strong>
                </section>
                {delivery?.needs === "link" && (
                    <section>
                        <h3>Verify your linked parent</h3>
                        <code>{delivery.parent}</code>
                    </section>
                )}
                {delivery?.needs === "create" && (
                    <p>
                        Create an embedded Ethereum wallet in Privy for this
                        account. You’ll approve the mint separately.
                    </p>
                )}
                {delivery?.needs === "ready" && (
                    <section>
                        <h3>Delivery</h3>
                        <div className="destination">
                            <div className="row">
                                <span>Mint to Privy</span>
                                <code>{delivery.wallet}</code>
                            </div>
                            {delivery.wallet !== delivery.recipient && (
                                <div className="row">
                                    <span>Then send to parent</span>
                                    <code>{delivery.recipient}</code>
                                </div>
                            )}
                        </div>
                    </section>
                )}
                {delivery?.needs === "ready" && funding && !card && (
                    <section>
                        <h3>Sepolia balance</h3>
                        <strong>{eth(funding.balance)} test ETH</strong>
                        {funding.state === "eligible" && (
                            <>
                                <p>
                                    Get {eth(funding.amount!)} free test ETH for
                                    your first postcard. This brings your
                                    receiving wallet to 0.002 Sepolia ETH.
                                </p>
                                <small>
                                    One top-up per account and wallet while the
                                    five spots last. You’ll review the mint
                                    separately.
                                </small>
                            </>
                        )}
                        {funding.state === "pending" && (
                            <p>
                                Transfer submitted.{" "}
                                <a
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    href={
                                        "https://sepolia.etherscan.io/tx/" +
                                        funding.hash
                                    }
                                >
                                    View transfer ↗
                                </a>{" "}
                                Check your balance after confirmation.
                            </p>
                        )}
                        {funding.state === "unavailable" && (
                            <p>
                                No top-up available. Check again if you’re
                                waiting for a transfer, or add Sepolia test ETH
                                to your receiving wallet.
                            </p>
                        )}
                        {funding.state === "funded" && (
                            <p>
                                Ready to mint. Your wallet will ask for
                                approval.
                            </p>
                        )}
                    </section>
                )}
                <section>
                    <h3>Ethereum Sepolia · Testnet</h3>
                    <code>{contract}</code>
                    <p>
                        $2 equivalent · Creator $1.96 (98%) · Oncyber $0.04
                        (2%).
                    </p>
                    <details>
                        <summary>Payout addresses</summary>
                        <small>Creator · rayan.eth</small>
                        <code>{creator}</code>
                        <small>Oncyber</small>
                        <code>{oncyber}</code>
                    </details>
                    {delivery?.needs === "ready" && (
                        <p>
                            The receiving wallet pays the mint price and network
                            gas in Sepolia test ETH.
                        </p>
                    )}
                    {card && (
                        <div className="destination">
                            <div>
                                Mint price · {eth(card.priceWei)} test ETH
                            </div>
                            {quote && (
                                <div>
                                    Estimated gas · {eth(quote.gasWei)} test ETH
                                </div>
                            )}
                            <small>
                                Quote expires at{" "}
                                {new Date(
                                    card.deadline * 1000
                                ).toLocaleTimeString()}
                                . Your wallet shows the final gas amount.
                            </small>
                        </div>
                    )}
                    <p>
                        {card
                            ? "This print is now public."
                            : "Publishing makes this photo and score public on IPFS, even if you cancel minting. Only publish content you can share."}
                    </p>
                    {card && <code>{card.uri}</code>}
                    <p role="status">
                        {error ||
                            (!ready
                                ? "Loading Privy…"
                                : status?.state === "confirmed"
                                ? "Mint confirmed. Delivery verified."
                                : status?.state === "failed"
                                ? "Couldn’t verify delivery. Check the transaction before retrying."
                                : status
                                ? "Waiting for confirmation. Closing won’t cancel a submitted transaction."
                                : "")}
                    </p>
                    {status?.hash && /^0x[0-9a-f]{64}$/i.test(status.hash) && (
                        <a
                            href={
                                "https://sepolia.etherscan.io/tx/" + status.hash
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            View transaction ↗
                        </a>
                    )}
                </section>
            </div>
            <footer>
                <small>Sepolia only · Test ETH, no real USD charge</small>
                <div className="actions">
                    {funding?.state === "eligible" && !card && (
                        <button disabled={disabled} onClick={verify}>
                            Check balance
                        </button>
                    )}
                    <button
                        onClick={() => {
                            const link = document.createElement("a");
                            link.href = canvas.toDataURL("image/png");
                            link.download =
                                "luna-luna-gallery-" + offer.score + ".png";
                            link.click();
                        }}
                    >
                        Save PNG
                    </button>
                    {authenticated && !card && (
                        <button
                            disabled={disabled}
                            onClick={() => void logout()}
                        >
                            Switch Privy account
                        </button>
                    )}
                    {action}
                </div>
            </footer>
        </dialog>
    );
}
export function mountWallet(container: HTMLElement, props: Props) {
    const root = createRoot(container);
    props.canvas.style.cssText =
        "display:block;width:100%;height:auto;border-radius:var(--oc-radius-inset);margin-bottom:20px";
    props.canvas.setAttribute("aria-label", "Your gallery postcard");
    root.render(
        <PrivyProvider
            appId={props.capability.appId}
            config={{
                defaultChain: sepolia,
                supportedChains: [sepolia],
                loginMethods:
                    props.capability.method === "google"
                        ? ["google"]
                        : ["wallet"],
                embeddedWallets: {
                    ethereum: { createOnLogin: "off" },
                    showWalletUIs: true,
                },
            }}
        >
            <Controls {...props} />
        </PrivyProvider>
    );
    return () => root.unmount();
}
