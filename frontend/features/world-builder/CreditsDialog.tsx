import { useEffect, useRef, useState } from "react";
import api from "@api/worldBuilder/_api";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "@styles/brand";
import {
    MAX_EDIT_MICROS,
    PACKS,
    splitCredits,
    type CreditOrder,
} from "./credits";
import { connectTempo, fundTempo, payTempo, prepareTempo } from "./tempoClient";

type Credits = NonNullable<Awaited<ReturnType<typeof api.access>>["credits"]>;
const usd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
});
const percent = new Intl.NumberFormat("en-US", {
    style: "percent",
    maximumFractionDigits: 6,
});
export const creditAmount = (micros: number) => usd.format(micros / 1_000_000);
const ousd = (cents: number) => (cents / 100).toFixed(2) + " OUSD";
const transaction = /^0x[0-9a-f]{64}$/i;
const receiptKey = (id: string) => "oncyber.worldBuilder.receipt." + id;

// Only the server can credit an account. A cached hash just helps find a
// receipt if a transfer succeeded but the confirmation request was lost.
function savedHash(order?: CreditOrder) {
    if (!order) return "";
    if (order.hash) return order.hash;
    try {
        return sessionStorage.getItem(receiptKey(order.id)) || "";
    } catch {
        return "";
    }
}
function saveHash(id: string, hash?: string) {
    try {
        if (hash) sessionStorage.setItem(receiptKey(id), hash);
        else sessionStorage.removeItem(receiptKey(id));
    } catch {
        /* The server can look up this transfer by memo too. */
    }
}

function OrderId({ id }: { id: string }) {
    const [status, setStatus] = useState("");
    async function copy() {
        try {
            await navigator.clipboard.writeText(id);
            setStatus("Copied");
        } catch {
            setStatus("Select the order ID and copy it manually.");
        }
    }
    return (
        <div className="creditDetails">
            <div className="row">
                <small>Order ID</small>
                <button
                    className="tool"
                    aria-label="Copy order ID"
                    onClick={copy}
                >
                    Copy
                </button>
            </div>
            <span>{id}</span>
            {status && <small role="status">{status}</small>}
        </div>
    );
}

export default function CreditsDialog({
    account,
    credits,
    refresh,
    close,
}: {
    account: string;
    credits: Credits;
    refresh: () => void;
    close: () => void;
}) {
    const { checkout, pending } = credits;
    const origin = checkout?.origin;
    const dialog = useRef<HTMLDialogElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const lock = useRef<AbortController | null>(null);
    const attempted = useRef(false);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState("");
    const [message, setMessage] = useState("");
    const [order, setOrder] = useState(pending);
    const [hash, setHash] = useState(() => savedHash(pending));
    const [wallet, setWallet] = useState("");
    const [pack, setPack] = useState<number>(PACKS[0]);
    const [step, setStep] = useState<
        "choose" | "review" | "receipt" | "abandon" | "paid" | "closed"
    >(pending ? "receipt" : "choose");
    const [balance, setBalance] = useState(credits.balanceMicros);
    const cents = order?.cents ?? pack;
    // A receipt keeps the original pack and fee even after prices change.
    const { feeMicros, creditMicros } =
        order?.feeMicros != null && order.creditMicros != null
            ? order
            : splitCredits(cents);
    const feeRate = percent.format(feeMicros / (feeMicros + creditMicros));

    const title = {
        choose: checkout ? "Add AI credits" : "AI credits",
        review: "Review payment",
        receipt: "Check payment",
        abandon: "Close this order?",
        paid: "Payment confirmed",
        closed: "Order closed",
    }[step];

    function dismiss() {
        // Closing mid-checkout can leave a pending order on the server.
        if (step !== "paid" && step !== "closed") refresh();
        close();
    }

    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        let disposed = false;
        if (origin && !pending)
            void prepareTempo(origin)
                .then(() => {
                    if (!disposed) setReady(true);
                })
                .catch(() => {
                    if (!disposed)
                        setMessage(
                            "Tempo is unavailable here. Reopen this window to try again."
                        );
                });
        return () => {
            disposed = true;
            lock.current?.abort();
            node.close();
        };
    }, [origin, pending]);
    useEffect(() => {
        dialog.current.scrollTop = 0;
        heading.current.focus({ preventScroll: true });
    }, [step]);

    async function run(
        label: string,
        action: (signal: AbortSignal) => Promise<void>,
        error: string
    ) {
        if (lock.current) return;
        const controller = new AbortController();
        lock.current = controller;
        setBusy(label);
        setMessage("");
        try {
            await action(controller.signal);
        } catch {
            if (!controller.signal.aborted) setMessage(error);
        } finally {
            lock.current = null;
            if (!controller.signal.aborted) setBusy("");
        }
    }
    function connect() {
        void run(
            "Opening Tempo…",
            async (signal) => {
                const address = await connectTempo(origin, signal);
                if (!signal.aborted) setWallet(address);
            },
            "Tempo did not connect. No payment was requested."
        );
    }
    function fund() {
        void run(
            "Opening wallet funding…",
            async (signal) => {
                await fundTempo(origin, wallet, cents, signal);
                if (!signal.aborted)
                    setMessage(
                        "Check your Tempo balance before paying. Funding your wallet does not buy AI credits."
                    );
            },
            "Check your Tempo balance before funding again. No AI credits were purchased."
        );
    }
    function review() {
        void run(
            "Preparing order…",
            async (signal) => {
                const terms = splitCredits(pack);
                const quote = await api.order({
                    expectedAccount: account,
                    payer: wallet,
                    cents: pack,
                });
                if (signal.aborted) return;
                // Never replace what the creator chose with different terms.
                if (
                    quote.origin !== origin ||
                    quote.origin !== window.location.origin ||
                    quote.recipient.toLowerCase() !==
                        checkout.recipient.toLowerCase() ||
                    quote.payer.toLowerCase() !== wallet.toLowerCase() ||
                    quote.cents !== pack ||
                    quote.feeMicros !== terms.feeMicros ||
                    quote.creditMicros !== terms.creditMicros ||
                    quote.hash
                )
                    throw Error();
                setOrder(quote);
                setStep("review");
            },
            "Could not prepare this order. Close and reopen credits to check for an existing order."
        );
    }
    async function verify(signal: AbortSignal, tx: string) {
        const result = await api.confirm({
            id: order.id,
            ...(tx && { hash: tx }),
        });
        if (signal.aborted) return;
        if (result.status === "paid") {
            saveHash(order.id);
            setBalance(result.balanceMicros);
            setStep("paid");
            refresh();
        } else
            setMessage(
                result.status === "pending"
                    ? "Still waiting for the receipt. Check again later. Do not pay twice."
                    : "No matching payment was verified. Check the transaction in Tempo."
            );
    }
    function pay() {
        if (attempted.current || lock.current || step !== "review") return;
        // Consume this payment action before opening Tempo. A closed popup,
        // timeout or reload can only lead to receipt checks, never a resend.
        attempted.current = true;
        setStep("receipt");
        void run(
            "Confirm in Tempo…",
            async (signal) => {
                const tx = await payTempo(origin, order, signal);
                if (!transaction.test(tx)) throw Error();
                saveHash(order.id, tx);
                if (signal.aborted) return;
                setHash(tx);
                setBusy("Checking receipt…");
                await verify(signal, tx);
            },
            "Payment unconfirmed. Check your Tempo activity and look up this receipt before starting another order."
        );
    }
    function abandon() {
        void run(
            "Closing order…",
            async (signal) => {
                await api.abandon({ id: order.id });
                if (signal.aborted) return;
                setStep("closed");
                refresh();
            },
            "Could not close the order. Check the receipt first."
        );
    }

    function openReceipt(item?: CreditOrder) {
        setOrder(item);
        setMessage("");
        setHash(savedHash(item));
        setStep(item ? "receipt" : "choose");
    }

    const older = credits.recoverable || [];
    const price = (
        <div className="creditSummary">
            <div className="row">
                <span>You pay</span>
                <strong>{ousd(cents)}</strong>
            </div>
            <div className="row muted">
                <span>Oncyber fee · {feeRate} included</span>
                <span>{creditAmount(feeMicros)}</span>
            </div>
            <div className="row">
                <span>You receive</span>
                <strong>{creditAmount(creditMicros)} in AI credits</strong>
            </div>
        </div>
    );
    const addresses = order && (
        <div className="creditDetails">
            <small>From · Tempo mainnet</small>
            <span>{order.payer}</span>
            <small>Pay to · {order.origin}</small>
            <span>{order.recipient}</span>
        </div>
    );

    function choose() {
        return (
            <>
                <p>
                    Each Oncyber world builder AI request requires a{" "}
                    {creditAmount(MAX_EDIT_MICROS)} hold. We charge up to that
                    amount only when the edit is saved. Quick edits, failed
                    builds and cancellations are free.
                </p>
                <details>
                    <summary>How usage is priced</summary>
                    <p>
                        We release the unused part of the hold. If Gray doesn’t
                        report a charge, we estimate it from token counts and
                        the model’s catalog rates.
                    </p>
                </details>
                {checkout ? (
                    <>
                        <div
                            className="packs"
                            role="group"
                            aria-label="Payment amount in OUSD"
                        >
                            {PACKS.map((value) => (
                                <button
                                    className="tool"
                                    key={value}
                                    disabled={!!busy}
                                    aria-pressed={value === pack}
                                    onClick={() => {
                                        setPack(value);
                                        setMessage("");
                                    }}
                                >
                                    {usd.format(value / 100)}
                                </button>
                            ))}
                        </div>
                        {price}
                        {!wallet ? (
                            <ActionButton
                                disabled={!!busy || !ready}
                                $variant="blue"
                                onClick={connect}
                            >
                                Connect Tempo
                            </ActionButton>
                        ) : (
                            <>
                                <div className="creditDetails">
                                    <small>Your Tempo wallet</small>
                                    <span>{wallet}</span>
                                    <button
                                        className="tool"
                                        disabled={!!busy}
                                        onClick={fund}
                                    >
                                        Add OUSD to wallet
                                    </button>
                                    <p>
                                        Funding your wallet is separate from
                                        buying credits.
                                    </p>
                                </div>
                                <ActionButton
                                    disabled={!!busy}
                                    $variant="blue"
                                    onClick={review}
                                >
                                    Review payment
                                </ActionButton>
                            </>
                        )}
                    </>
                ) : (
                    <p>New credit purchases are paused.</p>
                )}
                {older.length > 0 && (
                    <details>
                        <summary>Past orders</summary>
                        <p>Check up to five recently closed orders.</p>
                        {older.map((item) => (
                            <button
                                key={item.id}
                                className="tool list"
                                disabled={!!busy}
                                onClick={() => openReceipt(item)}
                            >
                                {ousd(item.cents)} ·{" "}
                                {new Date(item.createdAt).toLocaleString()}
                                <Icon name="arrow" />
                            </button>
                        ))}
                    </details>
                )}
            </>
        );
    }

    function checkReceipt() {
        const check = () =>
            void run(
                "Checking receipt…",
                (signal) => verify(signal, hash),
                "Could not check the receipt. Try again later."
            );
        return (
            <>
                {price}
                {addresses}
                <p>
                    Check this order without sending another payment. Leave the
                    hash blank to look up the original transfer.
                </p>
                <input
                    aria-label="Tempo transaction hash"
                    placeholder="Tempo transaction hash (optional)"
                    spellCheck={false}
                    autoComplete="off"
                    value={hash}
                    disabled={!!busy}
                    onChange={(e) => setHash(e.target.value.trim())}
                />
                <ActionButton
                    disabled={!!busy || (!!hash && !transaction.test(hash))}
                    $variant="blue"
                    onClick={check}
                >
                    Check receipt
                </ActionButton>
                {older.some((item) => item.id === order.id) ? (
                    <button
                        className="tool"
                        disabled={!!busy}
                        onClick={() => openReceipt()}
                    >
                        Back to credits
                    </button>
                ) : (
                    <button
                        className="tool"
                        disabled={!!busy}
                        onClick={() => {
                            setMessage("");
                            setStep("abandon");
                        }}
                    >
                        I didn’t submit payment
                    </button>
                )}
            </>
        );
    }

    function content() {
        switch (step) {
            case "choose":
                return choose();
            case "receipt":
                return checkReceipt();
            case "review":
                return (
                    <>
                        {price}
                        {addresses}
                        <p>
                            One payment for Oncyber world builder AI credits.
                            Review any network fees in Tempo.
                        </p>
                        <ActionButton
                            disabled={!!busy}
                            $variant="blue"
                            onClick={(e) => {
                                if (e.detail <= 1) pay();
                            }}
                        >
                            Pay {ousd(cents)}
                        </ActionButton>
                        <button
                            className="tool"
                            disabled={!!busy}
                            onClick={() => setStep("abandon")}
                        >
                            Cancel order
                        </button>
                    </>
                );
            case "abandon":
                return (
                    <>
                        <p>
                            Close this order only if you didn’t submit payment.
                            This will not stop a transfer that’s already on its
                            way. Save the order ID for recovery. We show only
                            the five most recently closed orders.
                        </p>
                        <ActionButton disabled={!!busy} onClick={abandon}>
                            I didn’t pay · Close order
                        </ActionButton>
                        <button
                            className="tool"
                            disabled={!!busy}
                            onClick={() => {
                                setMessage("");
                                setStep(
                                    pending || attempted.current
                                        ? "receipt"
                                        : "review"
                                );
                            }}
                        >
                            Keep order
                        </button>
                    </>
                );
            case "closed":
                return (
                    <>
                        <p>
                            Check your Tempo activity before starting another
                            order. If a transfer arrives later, check it under
                            Past orders.
                        </p>
                        <ActionButton onClick={close}>Done</ActionButton>
                    </>
                );
            case "paid":
                return (
                    <>
                        <p role="status">
                            {creditAmount(creditMicros)} in Oncyber world
                            builder credits confirmed.
                        </p>
                        <ActionButton $variant="blue" onClick={close}>
                            Back to building
                        </ActionButton>
                    </>
                );
        }
    }
    return (
        <dialog
            ref={dialog}
            className="creditDialog"
            aria-label={title}
            onCancel={(event) => {
                event.preventDefault();
                dismiss();
            }}
        >
            <section>
                <div className="row">
                    <h2 ref={heading} tabIndex={-1}>
                        {title}
                    </h2>
                    <button
                        className="tool"
                        aria-label="Close credits"
                        onClick={dismiss}
                    >
                        <Icon name="close" />
                    </button>
                </div>
                <div className="creditBalance">
                    <div className="row">
                        <span>Available AI credits</span>
                        <strong>{creditAmount(balance)}</strong>
                    </div>
                    {credits.heldMicros > 0 && (
                        <small>
                            {creditAmount(credits.heldMicros)} reserved for
                            active edits
                        </small>
                    )}
                </div>
                {order && step !== "review" && <OrderId id={order.id} />}
                {content()}
                {(busy || message) && (
                    <p className="notice" role="status">
                        {busy || message}
                    </p>
                )}
            </section>
        </dialog>
    );
}
