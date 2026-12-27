import {
    lazy,
    Suspense,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { UserContext } from "@components/context/UserContext";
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
    FEE_PERCENT,
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
import { Sheet } from "@features/games/commerce/mainnet/checkoutStyle";
import { CheckoutBalance } from "@features/games/commerce/mainnet/CheckoutBalance";
import { CheckoutBrand } from "@features/games/commerce/mainnet/CheckoutBrand";
import {
    balanceChanged,
    useAccountWallet,
} from "@features/games/commerce/accountWallet";
import {
    MAX_DRINK_FEE,
    ORIGIN,
    RECIPIENT,
    hash,
    same,
} from "@features/games/commerce/mainnet/terms";
import { withTransferLock } from "@features/games/commerce/mainnet/journal";
import {
    canFund,
    fundEmbedded,
} from "@features/games/commerce/mainnet/embeddedFunding";
import type { EmbeddedTempo } from "@features/games/commerce/mainnet/embedded";
import type { BirdDeposit } from "@features/games/birdwatch/BirdFundingSheet";

const FundingSheet = lazy(() =>
    import("@features/games/birdwatch/BirdFundingSheet").then((m) => ({
        default: m.BirdFundingSheet,
    }))
);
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
    const session = useContext(UserContext);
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
        same(terms.recipient, RECIPIENT);
    const [pack, select] = useState<number>(500);
    const [order, setOrder] = useState<CreditOrder>(credits?.pending);
    const [review, setReview] = useState(false);
    const [paid, setPaid] = useState<number>();
    const [checking, setChecking] = useState("");
    const [error, warn] = useState("");
    const [deposit, setDeposit] = useState<BirdDeposit>();
    const [low, setLow] = useState(false);
    const wallet = useRef<EmbeddedTempo>();
    const lifetime = useRef<AbortController>();
    const task = useRef(false);
    const preview = useAccountWallet(enabled ? account : undefined, true);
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
        if (deposit) return;
        const el = dialog.current;
        el.querySelector("h2")?.setAttribute("autofocus", "");
        // Let Privy's own confirmation appear above the shared game sheet.
        if (busy) el.show();
        else el.showModal();
        return () => el.close();
    }, [deposit, busy]);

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
        const [{ connectEmbedded }, { openTempo }] = await Promise.all([
            import("@features/games/commerce/moments/sepolia/EmbeddedTempo"),
            import("@features/games/commerce/mainnet/sdk"),
        ]);
        if (signal.aborted) return;
        const w =
            wallet.current ??
            (await connectEmbedded(account, signal, () => {
                wallet.current = undefined;
                setReview(false);
                setDeposit(undefined);
                warn("Wallet disconnected. Reopen credits to continue.");
            }));
        if (signal.aborted) {
            w.dispose();
            return;
        }
        wallet.current = w;
        const chain = openTempo();
        const readBalance = () => chain.balance(w.address);
        const balance = await readBalance();
        if (signal.aborted || w !== wallet.current) return;
        const shortfall = balance < BigInt(pack * 10_000) + MAX_DRINK_FEE;
        if (funding || shortfall) {
            setLow(shortfall);
            setDeposit({
                owner: w.address,
                balance,
                readBalance,
                walletFunding: !!w.fundFromWallet,
                embeddedFunding: !!w.addFunds,
                async addEmbeddedFunds(abort, direct) {
                    if (
                        signal.aborted ||
                        abort.aborted ||
                        w !== wallet.current ||
                        document.hidden ||
                        !canFund(w, direct)
                    )
                        throw Error("inactive");
                    return fundEmbedded(w, abort, direct);
                },
            });
            return;
        }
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
            !same(quote.recipient, RECIPIENT) ||
            quote.cents !== pack ||
            quote.creditMicros !== split.creditMicros ||
            quote.feeMicros !== split.feeMicros ||
            quote.hash ||
            !hash(quote.memo)
        )
            throw Error("quote");
        setReview(true);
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
        warn("Payment unconfirmed. Check this receipt again before paying.");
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
              label: "Pay " + price / 100 + " OUSD",
              run: () => work("Paying…", pay),
          }
        : handoff
        ? { label: handoff.label, run: handoff.open }
        : offline
        ? { label: "Try again", run: () => work("Checking…", refresh) }
        : enabled
        ? {
              label: low ? "Add funds" : "Review payment",
              run: () => work("Opening wallet…", (s) => prepare(low, s)),
          }
        : { label: "Back to creator", run: close };

    if (deposit)
        return createPortal(
            <Suspense
                fallback={
                    <Sheet open data-console-checkout>
                        <aside>
                            <header>Opening funding…</header>
                        </aside>
                    </Sheet>
                }
            >
                <FundingSheet
                    consoleLayout
                    source={deposit}
                    account={account}
                    profile={{
                        connection: session?.walletConnection,
                        defaultWallet: session?.defaultWallet,
                        linkedWallets: session?.linkedWallets,
                    }}
                    brand={<CheckoutBrand busy={false} />}
                    close={close}
                    back={(_, received) => {
                        setDeposit(undefined);
                        if (received) setLow(false);
                        balanceChanged();
                    }}
                />
            </Suspense>,
            document.body
        );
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
                                                : "AI credits after Oncyber’s fee"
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
                                                setLow(false);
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
                                        gameWallet={false}
                                        displayBalance={
                                            preview?.amount ??
                                            preview?.spendable ??
                                            "Add funds"
                                        }
                                        locked={busy}
                                        addFunds={() =>
                                            work("Opening wallet…", (s) =>
                                                prepare(true, s)
                                            )
                                        }
                                    />
                                )}
                                <dl>
                                    <div>
                                        <dt>You pay</dt>
                                        <dd>{price / 100} OUSD</dd>
                                    </div>
                                    <div>
                                        <dt>Oncyber fee · {FEE_PERCENT}%</dt>
                                        <dd>{dollars(split.feeMicros)}</dd>
                                    </div>
                                    {order && (
                                        <>
                                            <div>
                                                <dt>Tempo network fee</dt>
                                                <dd>
                                                    Up to{" "}
                                                    {dollars(
                                                        Number(MAX_DRINK_FEE)
                                                    )}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt>From</dt>
                                                <dd title={order.payer}>
                                                    {short(order.payer)}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt>To Oncyber</dt>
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
                                                Check {o.cents / 100} OUSD ·{" "}
                                                {o.id.slice(0, 6)}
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
                    {order && !done && !busy && (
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
