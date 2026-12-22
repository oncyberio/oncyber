import { useEffect, useRef, useState, type RefObject } from "react";
import { baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../../interface/gameControls";
import { registerCounter } from "../accountWallet";
import { connectFrame, foreground } from "../social/bridge";
import { CheckoutBrand } from "./CheckoutBrand";
import { Sheet, Toast, paidHold } from "./checkoutStyle";
import { amount, catalog, RECIPIENT, ORIGIN, PRICE } from "./terms";
import { mainnetVisit, type State, type MainnetVisit } from "./visit";

function Address({
    address,
    deposit = false,
}: {
    address: string;
    deposit?: boolean;
}) {
    const [copied, setCopied] = useState(false);
    const label = deposit ? "Your Tempo address" : "Pay to";
    return (
        <details>
            <summary className="line">
                <span>{label}</span>
                <span className="suffix">
                    <bdi>
                        {address.slice(0, 6)}…{address.slice(-4)}
                    </bdi>
                    <Icon name="chevron" size={16} />
                </span>
            </summary>
            <div className="expanded">
                <code>{address}</code>
                {deposit && (
                    <>
                        <p>Only send OUSD on Tempo to this address.</p>
                        <button
                            className="link"
                            type="button"
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(
                                        address
                                    );
                                    setCopied(true);
                                } catch {
                                    setCopied(false);
                                }
                            }}
                        >
                            <Icon name={copied ? "check" : "copy"} size={16} />
                            {copied ? "Copied" : "Copy address"}
                        </button>
                    </>
                )}
            </div>
        </details>
    );
}

function WalletLinks({ receipt }: { receipt?: string }) {
    return (
        <div className="links">
            {receipt && (
                <a
                    href={"https://explore.tempo.xyz/tx/" + receipt}
                    rel="noopener noreferrer"
                    target="_blank"
                >
                    View transaction <Icon name="arrow" size={15} />
                </a>
            )}
            <a
                href="https://wallet.tempo.xyz"
                rel="noopener noreferrer"
                target="_blank"
            >
                Open Tempo Wallet <Icon name="arrow" size={15} />
            </a>
        </div>
    );
}

type SheetProps = {
    view: State;
    visit: MainnetVisit;
    closing?: boolean;
    paid?: boolean;
};

export function CheckoutSheet({ view, visit, closing, paid }: SheetProps) {
    const [allow, setAllow] = useState(false);
    const [returned, setReturned] = useState(false);
    const ref = useRef<HTMLDialogElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const { buying, busy, grant, owner, receipt, ready, checking, balance } =
        view;
    const pending = !!busy && !paid;
    const locked = !!busy || !ready || closing;
    const funding = !!(view.funding && owner && !returned && !checking);
    const buyer = buying && !funding;
    const manage = !checking && !funding && !buying;
    const title = funding
        ? "Add funds"
        : checking
        ? "Check payment"
        : buyer
        ? catalog.lemonade.name
        : "Tempo wallet";
    const sub = checking
        ? "Cold lemonade · Luna Luna 1987"
        : buyer
        ? "Luna Luna 1987"
        : funding
        ? "Choose a network and token in Tempo."
        : "Tempo mainnet";
    useEffect(() => {
        const el = ref.current;
        el.showModal();
        return () => el.close();
    }, []);
    useEffect(() => {
        heading.current?.focus({ preventScroll: true });
        ref.current?.querySelector(".scroll")?.scrollTo?.(0, 0);
    }, [title]);
    const back = () => setReturned(true);
    const addFunds = () => {
        setReturned(false);
        if (!view.funding) void visit.connect();
    };
    const action = !ready
        ? { label: "Retry connection", run: visit.init }
        : checking
        ? { label: "Check payment", run: visit.retry }
        : funding
        ? { label: "Deposit OUSD", run: visit.fund }
        : buyer
        ? {
              label: grant
                  ? "Pay 2¢ from limit"
                  : allow
                  ? "Allow 10¢ and buy for 2¢"
                  : "Pay 2¢ with Tempo",
              run: () => visit.confirm(allow && !grant),
          }
        : { label: "Add funds", run: addFunds };
    const label = paid ? "Paid 2¢" : busy || action.label;
    const dismiss = () => {
        if (closing) return;
        visit.close();
    };
    return (
        <Sheet
            ref={ref}
            data-game-overlay="purchase"
            data-closing={closing || undefined}
            data-paid={paid || undefined}
            aria-label={
                funding
                    ? "Add funds"
                    : buying
                    ? "Luna Luna checkout"
                    : "Tempo wallet"
            }
            onCancel={(event) => {
                event.preventDefault();
                if (funding && !busy && !closing) back();
                else dismiss();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) dismiss();
            }}
        >
            <aside>
                <header>
                    <CheckoutBrand busy={pending} />
                    <button
                        type="button"
                        aria-label="Close"
                        disabled={!!busy || closing}
                        onClick={dismiss}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    <div className="content" key={title}>
                        {funding && (
                            <button
                                className="back link"
                                type="button"
                                disabled={locked}
                                onClick={back}
                            >
                                <Icon name="back" size={18} />
                                Back
                            </button>
                        )}
                        <div className="hero">
                            {buyer && !checking && (
                                <img
                                    src="/game-media/lemonade.webp"
                                    alt=""
                                    width="112"
                                    height="112"
                                />
                            )}
                            <h2 ref={heading} tabIndex={-1}>
                                {title}
                            </h2>
                            <p>{sub}</p>
                        </div>
                        {buyer && !checking && (
                            <div className="group">
                                <button
                                    type="button"
                                    className="line"
                                    aria-label="Add funds"
                                    disabled={locked}
                                    onClick={addFunds}
                                >
                                    <span>
                                        <Icon name="wallet" size={20} />
                                        {balance !== undefined
                                            ? amount(balance)
                                            : "Tempo wallet"}
                                    </span>
                                    <span className="add">
                                        <Icon name="plus" size={16} />
                                        Add funds
                                    </span>
                                </button>
                                <Address address={RECIPIENT} />
                            </div>
                        )}
                        {(funding || manage) && owner && (
                            <div className="group">
                                <div className="line">
                                    <span>
                                        {balance === undefined
                                            ? "OUSD balance"
                                            : amount(balance)}
                                    </span>
                                    <button
                                        type="button"
                                        aria-label="Refresh balance"
                                        className="link refresh"
                                        disabled={locked}
                                        onClick={visit.refresh}
                                    >
                                        <Icon name="refresh" size={18} />
                                    </button>
                                </div>
                                <Address key={owner} address={owner} deposit />
                            </div>
                        )}
                        {!checking &&
                            !funding &&
                            (grant && !(buyer && allow && busy) ? (
                                <div className="limit">
                                    <div className="line">
                                        <span>Luna Luna limit</span>
                                        <span>
                                            {amount(grant.remaining)} left
                                        </span>
                                    </div>
                                    <p>
                                        Lemonade and fees until{" "}
                                        {new Date(
                                            grant.expires * 1000
                                        ).toLocaleTimeString([], {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                        })}{" "}
                                        or until you leave.
                                    </p>
                                    <button
                                        className="link"
                                        disabled={locked}
                                        onClick={() => {
                                            setAllow(false);
                                            void visit.revoke();
                                        }}
                                    >
                                        Remove allowance
                                    </button>
                                </div>
                            ) : (
                                buyer && (
                                    <label className="auto">
                                        <span>Auto-pay in Luna Luna</span>
                                        <input
                                            aria-label="Auto-pay in Luna Luna"
                                            aria-describedby="lemonade-cap"
                                            type="checkbox"
                                            checked={allow}
                                            disabled={locked}
                                            onChange={(event) =>
                                                setAllow(event.target.checked)
                                            }
                                        />
                                        <small id="lemonade-cap">
                                            Up to 10¢ for lemonade and fees.
                                            Ends in 15 minutes or when you
                                            leave.
                                        </small>
                                    </label>
                                )
                            ))}
                        {(manage || checking) && (
                            <WalletLinks receipt={receipt} />
                        )}
                    </div>
                </div>
                <footer>
                    {view.message && <p role="alert">{view.message}</p>}
                    <ActionButton
                        data-main-action
                        aria-live="polite"
                        aria-atomic="true"
                        $variant="white"
                        disabled={!!busy || closing || paid}
                        onClick={action.run}
                    >
                        <span
                            className="action-label"
                            key={pending ? "pending" : label}
                        >
                            {paid ? (
                                <Icon
                                    className="tick"
                                    name="check"
                                    size={21}
                                    strokeWidth={2.4}
                                />
                            ) : busy ? (
                                <span className="spinner" aria-hidden="true" />
                            ) : ready && buyer && !checking ? (
                                <img
                                    src="/icons/lock.svg"
                                    alt=""
                                    width="17"
                                    height="17"
                                />
                            ) : null}
                            {pending ? <span key={label}>{label}</span> : label}
                            {!busy && !paid && funding && (
                                <Icon name="arrow" size={17} />
                            )}
                        </span>
                    </ActionButton>
                    <div className="support">
                        {pending ? (
                            <button
                                className="link"
                                type="button"
                                disabled={closing}
                                onClick={visit.stop}
                            >
                                Stop waiting
                            </button>
                        ) : buyer && !checking ? (
                            <small>
                                {amount(PRICE)} + network fee · Tempo mainnet
                            </small>
                        ) : funding ? (
                            <WalletLinks />
                        ) : manage ? (
                            <button
                                className="link"
                                type="button"
                                disabled={closing}
                                onClick={dismiss}
                            >
                                Done
                            </button>
                        ) : null}
                    </div>
                </footer>
            </aside>
        </Sheet>
    );
}
export function MainnetCheckout({
    account,
    frame,
    onBusyChange,
    onClose,
}: {
    account?: string;
    frame?: RefObject<HTMLIFrameElement>;
    onBusyChange?: (busy: boolean) => void;
    onClose?: () => void;
}) {
    const [view, set] = useState<State>({ open: false });
    // Keep only the presentation alive through the exit. Receipt verification
    // and fulfillment in the game never wait for a CSS animation.
    const [sheet, setSheet] = useState<State>();
    const session = useRef(0);
    const visible = !!sheet;
    const closing = visible && !view.open;
    const paid = closing && !!view.notice;
    const ref = useRef<MainnetVisit>();
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (location.origin !== ORIGIN || window !== window.top) {
            close.current?.();
            return;
        }
        let open = false;
        const visit = mainnetVisit(
            async () =>
                (
                    await import("@features/games/commerce/mainnet/sdk")
                ).openTempo(),
            foreground,
            (value) => {
                if (value.open && !open) session.current++;
                open = value.open;
                if (open) setSheet(value);
                set(value);
            }
        );
        ref.current = visit;
        const unlink =
            frame && account
                ? registerCounter(account, visit.manage)
                : undefined;
        const cleanup = frame?.current
            ? connectFrame(
                  frame.current,
                  catalog,
                  visit.suggest,
                  visit.cancel,
                  visit.reset
              )
            : undefined;
        if (!frame) visit.manage();
        return () => {
            ref.current = undefined;
            visit.dispose();
            unlink?.();
            cleanup?.();
        };
    }, [frame, account]);
    useEffect(() => {
        if (!closing) return;
        const reduced = window.matchMedia?.(
            "(prefers-reduced-motion: reduce)"
        ).matches;
        const delay =
            (paid ? paidHold : 0) + (reduced ? 0 : base.motion.standard);
        const timer = setTimeout(() => {
            setSheet(undefined);
            if (!frame) close.current?.();
        }, delay);
        return () => clearTimeout(timer);
    }, [closing, paid, frame]);
    useEffect(() => {
        if (!visible) return;
        document.exitPointerLock?.();
        onBusyChange?.(true);
        return () => {
            onBusyChange?.(false);
            frame?.current?.focus();
        };
    }, [visible, onBusyChange, frame]);
    if (sheet && ref.current)
        return (
            <CheckoutSheet
                key={session.current}
                view={sheet}
                visit={ref.current}
                closing={closing}
                paid={paid}
            />
        );
    if (view.grant && !view.busy)
        return (
            <Toast role="status">
                <button type="button" onClick={ref.current?.manage}>
                    {view.notice && <>{view.notice} · </>}
                    {amount(view.grant.remaining)} left · Manage
                </button>
            </Toast>
        );
    return view.busy || view.notice ? (
        <Toast role="status">{view.busy || view.notice}</Toast>
    ) : null;
}
