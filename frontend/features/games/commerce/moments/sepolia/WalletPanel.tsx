import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
    PrivyProvider,
    usePrivy,
    useSignTypedData,
    useCreateWallet,
} from "@privy-io/react-auth";
import { sepolia } from "viem/chains";
import { css } from "../panel";
import { post } from "../live";
import {
    typed,
    signedBy,
    validCid,
    type Capability,
    type Offer,
    type Card,
} from "./postcard";
import type { deliveryFor } from "./identity";

type Props = {
    capability: Capability;
    offer: Offer;
    canvas: HTMLCanvasElement;
    close: () => void;
    signal: AbortSignal;
};
type Delivery = ReturnType<typeof deliveryFor>;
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
    const { signTypedData } = useSignTypedData();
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
                    "Couldn’t confirm this step. Check the account and try again."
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
    function publish() {
        if (delivery?.needs !== "ready") return;
        return run("Publishing…", async () => {
            const { wallet, recipient } = delivery;
            const png = canvas.toDataURL("image/png").split(",")[1];
            const result = await request<{ card: Card }>("publish", {
                ...offer,
                consent: true,
                wallet,
                recipient,
                png,
            });
            const c = result.card;
            if (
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
    function collect() {
        if (!card) return;
        return run("Confirm in Privy…", async () => {
            const route = await request<Delivery>("verify");
            if (
                route.needs !== "ready" ||
                route.wallet !== card.wallet ||
                route.recipient !== card.recipient ||
                card.deadline <= Date.now() / 1000 ||
                signal.aborted
            )
                throw Error("Expired or changed");
            const { signature } = await signTypedData(typed(contract, card), {
                address: card.wallet,
                uiOptions: { showWalletUIs: true },
            });
            if (signal.aborted || !signedBy(contract, card, signature))
                throw Error("Invalid approval");
            setProgress("Submitting…");
            setStatus({ state: "submitting" });
            setStatus(
                await request<Status>("collect", {
                    nonce: card.nonce,
                    signature,
                })
            );
        });
    }
    function refresh() {
        return run("Checking…", async () => {
            const next = await request<Status>("status", { nonce: card.nonce });
            setStatus(next.state === "ready" ? undefined : next);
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
        : !card
        ? button("Publish photo to IPFS", publish)
        : !status
        ? button("Sign & mint", collect)
        : status.state === "confirmed" || status.state === "failed"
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
                <section>
                    <h3>Ethereum Sepolia · Testnet</h3>
                    <code>{contract}</code>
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
                <small>No charge · Test gas sponsored by Oncyber</small>
                <div className="actions">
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
