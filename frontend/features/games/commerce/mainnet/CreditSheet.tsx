import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ActionButton } from "@styles/brand";
import { openWindow } from "@utils/windowStack";
import Icon from "@features/landing-carousel/components/Icon";
import {
    dollars,
    type CreditAccess,
    type CreditApi,
} from "@features/world-builder/credits";
import {
    PACKS,
    MAX_EDIT_MICROS,
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
import { Sheet } from "@features/games/commerce/mainnet/checkoutStyle";
import { CheckoutBalance } from "@features/games/commerce/mainnet/CheckoutBalance";
import { CheckoutBrand } from "@features/games/commerce/mainnet/CheckoutBrand";
import { balanceChanged } from "@features/games/commerce/accountWallet";
import { ORIGIN, hash, same, decimalAmount } from "./terms";
import {
    baseBalance,
    checkedRecipient,
    maxExecutionWei,
} from "../moments/sepolia/baseCredits";
import { withTransferLock } from "@features/games/commerce/mainnet/journal";
import type { EmbeddedTempo } from "./embedded";

const delay = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
const short = (id: string) => id.slice(0, 6) + "…" + id.slice(-4);
type Props = {
    account: string;
    access?: CreditAccess;
    api: CreditApi;
    handoff?: {
        open: () => void;
        label: string;
        message: string;
        disabled?: boolean;
    };
    refresh: () => Promise<void>;
    close: () => void;
    signIn?: () => void;
    offline: boolean;
};

export default function CreditSheet({
    api,
    handoff,
    account,
    access,
    refresh,
    close,
    signIn,
    offline,
}: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const credits = access?.credits;
    const terms = credits?.checkout;
    const enabled =
        !!account &&
        !!terms &&
        process.env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED === "1" &&
        window.top === window &&
        location.origin === ORIGIN &&
        terms.origin === ORIGIN &&
        terms.rail === "base-usdc" &&
        checkedRecipient(terms.recipient) &&
        process.env.NEXT_PUBLIC_STUDIO_CREDIT_CHECKOUT === "1";
    const [pack, select] = useState<number>(500);
    const [order, setOrder] = useState<CreditOrder>(credits?.pending);
    const [review, setReview] = useState(false);
    const [paid, setPaid] = useState<number>();
    const [checking, setChecking] = useState("");
    const [error, warn] = useState("");
    const [funding, setFunding] = useState(false);
    const [funds, setFunds] = useState<{ stable: bigint; native: bigint }>();
    const wallet = useRef<EmbeddedTempo>();
    const lifetime = useRef<AbortController>();
    const task = useRef(false);

    const busy = !!checking;
    // The window stack registers once. Only a review that has never reached
    // the wallet can be cancelled when the user clicks outside or hits Esc.
    const dismiss = useRef(close);
    dismiss.current = () => {
        if (task.current) return;
        if (review && order) {
            void work("Closing…", async (signal) => {
                try {
                    await api.abandon({
                        expectedAccount: account,
                        id: order.id,
                    });
                } catch {
                    // The next access check will recover this unpaid order.
                } finally {
                    if (!signal.aborted) close();
                }
            });
        } else close();
    };
    const price = order?.cents ?? pack;
    const split = order ?? splitCredits(price);
    const pending = !!order && !review && paid === undefined;
    const isBase = order ? order.rail === "base-usdc" : true;
    const symbol = isBase ? "USDC" : "OUSD";
    const needed = BigInt(price * 10000);
    const low =
        funds && (funds.stable < needed || funds.native < maxExecutionWei);
    useEffect(() => {
        if (!pending || !order.hash || !isBase) return;
        const timer = setInterval(() => {
            if (!document.hidden && !task.current)
                void work("Checking…", (signal) => verify(order, signal));
        }, 30000);
        return () => clearInterval(timer);
    }, [pending, order]);
    useEffect(() => {
        if (credits?.pending && !order && paid === undefined)
            setOrder(credits.pending);
    }, [credits?.pending]);
    useLayoutEffect(() => {
        const signal = new AbortController();
        lifetime.current = signal;
        const leave = openWindow({
            canClose: () => !task.current,
            close: () => dismiss.current(),
            contains: (n) => !!dialog.current?.contains(n),
        });
        return () => {
            leave();
            signal.abort();
            wallet.current?.dispose();
            wallet.current = undefined;
        };
    }, []);
    useLayoutEffect(() => {
        const el = dialog.current;
        el.querySelector("h2")?.setAttribute("autofocus", "");
        // Let Privy's own confirmation appear above the shared game sheet.
        if (busy) el.show();
        else el.showModal();
        return () => el.close();
    }, [busy]);

    async function work(
        label: string,
        next: (signal: AbortSignal) => Promise<void>
    ) {
        if (task.current) return;
        task.current = true;
        const signal = lifetime.current.signal;
        warn("");
        setChecking(label);
        try {
            await next(signal);
        } catch {
            if (!signal.aborted) {
                warn(
                    "Couldn’t confirm that action. Check your wallet or try again."
                );
                await refresh();
            }
        } finally {
            task.current = false;
            if (!signal.aborted) setChecking("");
        }
    }
    async function prepare(funding: boolean, signal: AbortSignal) {
        if (!enabled || order || signal.aborted) return;
        const { connectEmbedded } = await import(
            "@features/games/commerce/moments/sepolia/EmbeddedTempo"
        );
        if (signal.aborted) return;
        const w =
            wallet.current ??
            (await connectEmbedded(account, signal, () => {
                wallet.current = undefined;
                setReview(false);
                setFunding(false);
                setFunds(undefined);
                warn("Wallet disconnected. Reopen credits to continue.");
            }));
        if (signal.aborted) {
            w.dispose();
            return;
        }
        wallet.current = w;
        const balance = await baseBalance(w.address, signal);
        if (signal.aborted || w !== wallet.current) return;
        setFunds(balance);
        if (
            funding ||
            balance.stable < BigInt(pack * 10000) ||
            balance.native < maxExecutionWei
        ) {
            setFunding(true);
            return;
        }
        setFunding(false);
        if (!w.buyCredits) throw Error("unavailable");
        const quote = await api.order({
            expectedAccount: account,
            payer: w.address,
            cents: pack,
        });
        if (signal.aborted) return;
        setOrder(quote);
        if (
            w !== wallet.current ||
            !same(w.address, quote.payer) ||
            quote.origin !== ORIGIN ||
            quote.rail !== "base-usdc" ||
            !same(quote.recipient, terms.recipient) ||
            quote.cents !== pack ||
            quote.creditMicros !== split.creditMicros ||
            quote.feeMicros !== split.feeMicros ||
            quote.hash ||
            !hash(quote.memo)
        )
            throw Error("quote");
        setReview(true);
    }
    async function topUp(asset: "USDC" | "ETH", signal: AbortSignal) {
        const w = wallet.current;
        if (!enabled || !w?.addBaseFunds || !funding || order)
            throw Error("funding");
        await w.addBaseFunds(asset, signal);
        if (!signal.aborted && w === wallet.current)
            await prepare(true, signal);
    }
    async function verify(
        item: CreditOrder,
        signal: AbortSignal,
        submitted?: string
    ) {
        setChecking("Verifying payment…");
        for (let i = 0; i < (submitted ? 4 : 1); i++) {
            if (i) await delay(1300);
            if (signal.aborted) return;
            const proof = await api.confirm({
                expectedAccount: account,
                id: item.id,
                hash: submitted || item.hash,
            });
            if (proof.status === "paid") {
                setPaid(proof.balanceMicros);
                balanceChanged();
                await refresh();
                return;
            }
            if (proof.status === "failed") break;
        }
        warn(
            item.rail === "base-usdc"
                ? "Waiting for Base to finalize. Check again in a few minutes. Don’t pay twice."
                : "Payment unconfirmed. Check this receipt again before paying."
        );
        await refresh();
    }
    async function pay(signal: AbortSignal) {
        const w = wallet.current;
        if (!enabled || !review || !w || !order || !w.buyCredits) {
            warn("Wallet unavailable. Close this order and try again.");
            return;
        }
        // Consume the one-shot review before signing. Reopening an uncertain
        // order can only check its receipt. It cannot send a second payment.
        setReview(false);
        let tx: string;
        try {
            await withTransferLock(w.address, () =>
                w.buyCredits(
                    order,
                    signal,
                    ({ transaction }) => {
                        tx = transaction;
                        setOrder({ ...order, hash: transaction });
                    },
                    () =>
                        !signal.aborted && wallet.current === w && task.current
                )
            );
        } catch {
            if (signal.aborted) return;
            if (!tx) {
                warn(
                    "Payment wasn’t confirmed. Check the receipt or close this unpaid order."
                );
                return;
            }
        }
        await verify(order, signal, tx);
    }
    async function abandon() {
        await api.abandon({ expectedAccount: account, id: order.id });
        await refresh();
        setReview(false);
        setOrder(undefined);
    }
    const done = paid !== undefined;
    const past = order && credits?.recoverable?.some((o) => o.id === order.id);
    const balance = paid ?? credits?.balanceMicros;
    const purchase = !done && !!(enabled || order);
    const title = done
        ? "Credits added"
        : review
        ? "Review payment"
        : pending
        ? "Payment status"
        : purchase
        ? "Add AI credits"
        : "AI credits";
    const primary = done
        ? { label: "Done", run: close }
        : !account && signIn
        ? {
              label: "Sign in",
              run: () => {
                  close();
                  signIn?.();
              },
          }
        : pending
        ? {
              label: "Check receipt",
              run: () => work("Checking…", (s) => verify(order, s)),
          }
        : review
        ? {
              label: "Pay " + price / 100 + " USDC",
              run: () => work("Paying…", pay),
          }
        : handoff
        ? { label: handoff.label, run: handoff.open }
        : offline
        ? { label: "Try again", run: () => work("Checking…", refresh) }
        : enabled
        ? {
              label: funding && low ? "Refresh balance" : "Review payment",
              run: () => work("Opening wallet…", (s) => prepare(false, s)),
          }
        : { label: "Back to creator", run: close };

    return createPortal(
        <Sheet
            ref={dialog}
            aria-label="AI credits"
            data-game-overlay="purchase"
            data-console-checkout
            data-product="credits"
            onCancel={(e) => {
                e.preventDefault();
                dismiss.current();
            }}
            onClick={(e) => {
                if (e.target === e.currentTarget) dismiss.current();
            }}
            onKeyDown={(e) => e.stopPropagation()}
        >
            <aside>
                <header>
                    <CheckoutBrand busy={busy} />
                    <button
                        type="button"
                        aria-label="Close credits"
                        disabled={busy}
                        onClick={() => dismiss.current()}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    <div className="credit-summary">
                        <div className="credit-amount">
                            <h2 tabIndex={-1}>{title}</h2>
                            {(balance != null || purchase) && (
                                <>
                                    <strong aria-live="polite">
                                        {dollars(
                                            purchase
                                                ? split.creditMicros
                                                : balance
                                        )}
                                    </strong>
                                    <p>
                                        {purchase
                                            ? balance
                                                ? "AI balance after payment · " +
                                                  dollars(
                                                      balance +
                                                          split.creditMicros
                                                  )
                                                : "AI credits · no platform fee"
                                            : "Available for AI edits"}
                                    </p>
                                </>
                            )}
                            {!!credits?.heldMicros && (
                                <p>{dollars(credits.heldMicros)} reserved</p>
                            )}
                            {purchase && !order && (
                                <div
                                    className="packs"
                                    role="group"
                                    aria-label="Credit pack"
                                >
                                    {PACKS.map((c) => (
                                        <button
                                            type="button"
                                            key={c}
                                            disabled={busy}
                                            aria-pressed={pack === c}
                                            onClick={() => {
                                                select(c);

                                                warn("");
                                            }}
                                        >
                                            ${c / 100}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        {purchase && (
                            <div className="credit-details">
                                {!order && (
                                    <CheckoutBalance
                                        gameWallet
                                        displayBalance={
                                            funds
                                                ? decimalAmount(funds.stable) +
                                                  " USDC"
                                                : "Add funds"
                                        }
                                        locked={busy}
                                        addFunds={() =>
                                            work("Opening wallet…", (s) =>
                                                prepare(true, s)
                                            )
                                        }
                                    />
                                )}
                                {funding && !order && funds && (
                                    <>
                                        <div className="links support">
                                            <button
                                                type="button"
                                                className="link"
                                                disabled={busy}
                                                onClick={() =>
                                                    work("Funding…", (s) =>
                                                        topUp("USDC", s)
                                                    )
                                                }
                                            >
                                                Add USDC
                                            </button>
                                            <button
                                                type="button"
                                                className="link"
                                                disabled={busy}
                                                onClick={() =>
                                                    work("Funding…", (s) =>
                                                        topUp("ETH", s)
                                                    )
                                                }
                                            >
                                                Add ETH for gas
                                            </button>
                                        </div>
                                        <p role="status">
                                            Base · {decimalAmount(funds.stable)}{" "}
                                            USDC ·{" "}
                                            {(
                                                Number(funds.native) / 1e18
                                            ).toFixed(6)}{" "}
                                            ETH
                                        </p>
                                        {low && (
                                            <p>
                                                {funds.stable < needed
                                                    ? "Add USDC on Base for this pack. "
                                                    : ""}
                                                {funds.native < maxExecutionWei
                                                    ? "Keep at least 0.00001 ETH on Base for network fees."
                                                    : ""}
                                            </p>
                                        )}
                                    </>
                                )}
                                <dl>
                                    <div>
                                        <dt>You pay</dt>
                                        <dd>
                                            {price / 100} {symbol} ·{" "}
                                            {isBase ? "Base" : "Tempo"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt>Oncyber fee</dt>
                                        <dd>{dollars(split.feeMicros)}</dd>
                                    </div>
                                    {order && (
                                        <>
                                            <div>
                                                <dt>Network fee</dt>
                                                <dd>
                                                    {isBase
                                                        ? "ETH on Base"
                                                        : "OUSD on Tempo"}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt>From</dt>
                                                <dd title={order.payer}>
                                                    {short(order.payer)}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt>
                                                    {isBase
                                                        ? "To Gray"
                                                        : "To Oncyber"}
                                                </dt>
                                                <dd title={order.recipient}>
                                                    {short(order.recipient)}
                                                </dd>
                                            </div>
                                        </>
                                    )}
                                </dl>
                                {!order && !!credits?.recoverable?.length && (
                                    <details>
                                        <summary className="line">
                                            Past orders
                                        </summary>
                                        {credits.recoverable.map((o) => (
                                            <button
                                                type="button"
                                                className="line"
                                                disabled={busy}
                                                key={o.id}
                                                onClick={() => {
                                                    setOrder(o);
                                                    warn("");
                                                }}
                                            >
                                                Check {o.cents / 100}{" "}
                                                {o.rail === "base-usdc"
                                                    ? "USDC"
                                                    : "OUSD"}{" "}
                                                · {o.id.slice(0, 6)}
                                            </button>
                                        ))}
                                    </details>
                                )}
                            </div>
                        )}
                        <div className="credit-copy">
                            {done ? (
                                <p role="status">
                                    {dollars(split.creditMicros)} added to your
                                    AI balance.
                                </p>
                            ) : !account ? (
                                <p>
                                    Sign in to use your game wallet for AI
                                    edits. You can build and play for free.
                                </p>
                            ) : offline ? (
                                <p>
                                    Couldn’t load your credits. Quick edits
                                    still work.
                                </p>
                            ) : !access ? (
                                <p>Checking credits…</p>
                            ) : (
                                <>
                                    {enabled && isBase && !pending && (
                                        <p>
                                            {review
                                                ? "100% goes to Gray. Base execution is capped at 0.00001 ETH plus the network’s data fee. Credits appear after finality, which can take about 20 minutes."
                                                : "Pay Gray from your game wallet with USDC on Base. You’ll need ETH on Base for gas."}
                                        </p>
                                    )}
                                    {handoff && !order && (
                                        <p role="status">{handoff.message}</p>
                                    )}
                                    {!enabled && !order && !handoff && (
                                        <p>
                                            {access.allowed
                                                ? "Credit purchases are paused here."
                                                : access.earlyAccess
                                                ? "AI top-ups are unavailable on this preview."
                                                : "Cloud AI is in early access."}
                                        </p>
                                    )}
                                    {!order && (
                                        <p>
                                            Up to {dollars(MAX_EDIT_MICROS)} per
                                            saved AI edit. Manual edits and
                                            playtests are free.
                                        </p>
                                    )}
                                    {pending && !busy && (
                                        <p>
                                            Checking the receipt won’t send
                                            another payment.
                                        </p>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </div>
                <footer>
                    {error && <p role="alert">{error}</p>}
                    <div className="actions">
                        <ActionButton
                            $variant="white"
                            $shape="pill"
                            type="button"
                            data-pending={busy || undefined}
                            disabled={busy || !!(handoff?.disabled && !order)}
                            onClick={primary.run}
                        >
                            {checking || primary.label}
                        </ActionButton>
                    </div>
                    {order &&
                        !done &&
                        !busy &&
                        (!order.hash || past || review) && (
                            <div className="links support">
                                <button
                                    type="button"
                                    className="link"
                                    onClick={() =>
                                        past
                                            ? setOrder(undefined)
                                            : work("Closing…", abandon)
                                    }
                                >
                                    {review
                                        ? "Cancel order"
                                        : past
                                        ? "Back to credits"
                                        : "I didn’t send payment"}
                                </button>
                            </div>
                        )}
                </footer>
            </aside>
        </Sheet>,
        document.body
    );
}
