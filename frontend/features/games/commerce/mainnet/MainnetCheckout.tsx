import { useEffect, useRef, useState, type RefObject } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../../interface/gameControls";
import { registerCounter } from "../accountWallet";
import { connectFrame, foreground } from "../social/bridge";
import { CheckoutBrand } from "./CheckoutBrand";
import { Sheet, Toast } from "./checkoutStyle";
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

type SheetProps = { view: State; visit: MainnetVisit };

export function CheckoutSheet({ view, visit }: SheetProps) {
    const [allow, setAllow] = useState(false);
    const [returned, setReturned] = useState(false);
    const ref = useRef<HTMLDialogElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const { buying, busy, grant, owner, receipt, ready, checking, balance } =
        view;
    const locked = !!busy || !ready;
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
    return (
        <Sheet
            ref={ref}
            data-game-overlay="purchase"
            aria-label={
                funding
                    ? "Add funds"
                    : buying
                    ? "Luna Luna checkout"
                    : "Tempo wallet"
            }
            onCancel={(event) => {
                event.preventDefault();
                if (funding && !busy) back();
                else visit.close();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) visit.close();
            }}
        >
            <aside>
                <header>
                    <CheckoutBrand busy={!!busy} />
                    <button
                        type="button"
                        aria-label="Close"
                        onClick={visit.close}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    <div className="content">
                        {funding && (
                            <button
                                className="back link"
                                type="button"
                                disabled={!!busy}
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
                            (grant ? (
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
                                            type="checkbox"
                                            checked={allow}
                                            disabled={locked}
                                            onChange={(event) =>
                                                setAllow(event.target.checked)
                                            }
                                        />
                                        <small>
                                            {allow
                                                ? "Up to 10¢ for this drink, later lemonades and fees. Ends in 15 minutes or when you leave."
                                                : "10¢ limit for 15 minutes, including fees"}
                                        </small>
                                    </label>
                                )
                            ))}
                        <footer>
                            {view.message && <p role="alert">{view.message}</p>}
                            {busy ? (
                                <>
                                    <p role="status">{busy}</p>
                                    <ActionButton onClick={visit.stop}>
                                        Stop waiting
                                    </ActionButton>
                                </>
                            ) : !ready ? (
                                <ActionButton onClick={visit.init}>
                                    Retry connection
                                </ActionButton>
                            ) : checking ? (
                                <ActionButton
                                    $variant="white"
                                    onClick={visit.retry}
                                >
                                    Check payment
                                </ActionButton>
                            ) : funding ? (
                                <ActionButton
                                    $variant="white"
                                    onClick={visit.fund}
                                >
                                    Deposit OUSD
                                    <Icon name="arrow" size={17} />
                                </ActionButton>
                            ) : buyer ? (
                                <ActionButton
                                    $variant="white"
                                    onClick={() =>
                                        visit.confirm(allow && !grant)
                                    }
                                >
                                    <img
                                        src="/icons/lock.svg"
                                        alt=""
                                        width="17"
                                        height="17"
                                    />
                                    {grant
                                        ? "Pay 2¢ from limit"
                                        : allow
                                        ? "Allow 10¢ and buy for 2¢"
                                        : "Pay 2¢ with Tempo"}
                                </ActionButton>
                            ) : (
                                <>
                                    <ActionButton
                                        $variant="white"
                                        onClick={addFunds}
                                    >
                                        Add funds
                                    </ActionButton>
                                    <button
                                        type="button"
                                        className="link"
                                        onClick={visit.close}
                                    >
                                        Done
                                    </button>
                                </>
                            )}
                            {buyer && !checking ? (
                                <small>
                                    {amount(PRICE)} + network fee · Tempo
                                    mainnet
                                </small>
                            ) : (
                                <WalletLinks
                                    receipt={funding ? undefined : receipt}
                                />
                            )}
                        </footer>
                    </div>
                </div>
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
    const ref = useRef<MainnetVisit>();
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (location.origin !== ORIGIN || window !== window.top) {
            close.current?.();
            return;
        }
        const visit = mainnetVisit(
            async () =>
                (
                    await import("@features/games/commerce/mainnet/sdk")
                ).openTempo(),
            foreground,
            (value) => {
                set(value);
                if (!frame && !value.open) close.current?.();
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
        if (!view.open) return;
        document.exitPointerLock?.();
        onBusyChange?.(true);
        return () => {
            onBusyChange?.(false);
            frame?.current?.focus();
        };
    }, [view.open, onBusyChange, frame]);
    if (view.open && ref.current)
        return <CheckoutSheet view={view} visit={ref.current} />;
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
