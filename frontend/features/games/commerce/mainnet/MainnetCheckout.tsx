import { useEffect, useRef, useState, type RefObject } from "react";
import styled from "styled-components";
import { lobbyTokens as lobby } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../../interface/gameControls";
import { registerCounter } from "../accountWallet";
import { Panel } from "../checkoutStyles";
import { connectFrame, foreground } from "../social/bridge";
import { amount, catalog, RECIPIENT, ORIGIN } from "./terms";
import { mainnetVisit, type State, type MainnetVisit } from "./visit";

const Sheet = styled(Panel)`
    .body {
        gap: 20px;
        padding-bottom: 16px;
    }
    .section {
        display: grid;
        gap: 10px;
        border-top: 1px solid var(--oc-line);
        padding-top: 18px;
    }
    .row {
        gap: 10px;
        flex-wrap: wrap;
    }
    .price {
        margin-left: auto;
        font-size: 30px;
        letter-spacing: -0.03em;
        font-weight: 500;
    }
    .small {
        font-size: 13px;
        line-height: 1.5;
        color: var(--oc-secondary);
    }
    code {
        display: block;
        overflow-wrap: anywhere;
        color: var(--oc-ink);
        user-select: all;
    }
    .link {
        font: inherit;
        text-decoration: underline;
        text-underline-offset: 3px;
        border: 0;
        background: none;
        padding: 0;
        color: var(--oc-ink);
        cursor: pointer;
    }
    .link:disabled {
        opacity: 0.5;
        cursor: default;
    }
    a {
        color: var(--oc-ink);
        text-underline-offset: 3px;
    }
    .opt {
        display: flex;
        align-items: center;
        gap: 10px;
        cursor: pointer;
    }
    .opt input {
        width: 18px;
        height: 18px;
        margin: 0;
        accent-color: var(--oc-ink);
    }
    .identity {
        min-width: 0;
        display: grid;
        gap: 6px;
    }
    .network {
        justify-content: center;
    }
`;
const Toast = styled.div`
    position: fixed;
    top: max(16px, env(safe-area-inset-top));
    left: 50%;
    transform: translateX(-50%);
    text-align: center;
    width: max-content;
    max-width: calc(100vw - 32px);
    padding: 12px 18px;
    background: ${lobby.vr.panel};
    color: ${lobby.color.ink};
    box-shadow: ${lobby.glass.shadow};
    border-radius: 24px;
    z-index: 15;
    font: 500 14px/1.4 var(--oc-font, sans-serif);
    pointer-events: none;
    button {
        pointer-events: auto;
        border: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
        text-underline-offset: 3px;
    }
    button:hover {
        text-decoration: underline;
    }
`;

function Sidebar({ view, visit }: { view: State; visit: MainnetVisit }) {
    const [allow, setAllow] = useState(false);
    const [copied, setCopied] = useState(false);
    const ref = useRef<HTMLDialogElement>(null);
    const { buying: buyer, busy, grant, owner, receipt, ready } = view;
    const locked = !!busy || !ready;
    useEffect(() => {
        setCopied(false);
    }, [owner]);
    useEffect(() => {
        const el = ref.current;
        el.showModal();
        return () => el.close();
    }, []);
    return (
        <Sheet
            ref={ref}
            data-game-overlay="purchase"
            aria-label={buyer ? "Luna Luna checkout" : "Tempo wallet"}
            onCancel={(e) => {
                e.preventDefault();
                visit.close();
            }}
            onClick={(e) => {
                if (e.target === e.currentTarget) visit.close();
            }}
        >
            <aside>
                <header>
                    <div className="brand">
                        <img
                            src="/brand/oncyber-original.svg"
                            width="24"
                            alt=""
                        />
                        <img
                            src="/brand/oncyber-wordmark-white.png"
                            width="84"
                            alt="Oncyber"
                        />
                    </div>
                    <button
                        type="button"
                        aria-label="Close"
                        onClick={visit.close}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="body">
                    {buyer ? (
                        <section className="purchase">
                            <div className="preview">
                                <img src="/game-media/lemonade.webp" alt="" />
                            </div>
                            <div>
                                <h2>Cold lemonade</h2>
                                <p>Luna Luna 1987</p>
                            </div>
                            <strong className="price">2¢</strong>
                        </section>
                    ) : (
                        <h2>Tempo wallet</h2>
                    )}
                    <section className="section">
                        <div className="row">
                            <h3>Tempo mainnet</h3>
                            <button
                                className="link"
                                disabled={locked}
                                onClick={() =>
                                    view.funding
                                        ? visit.fund()
                                        : visit.connect()
                                }
                            >
                                {view.funding ? "Deposit OUSD" : "Add funds"}
                            </button>
                        </div>
                        {owner && (
                            <div className="identity">
                                <div className="row small">
                                    <span>Your Tempo address</span>
                                    <button
                                        className="link"
                                        onClick={async () => {
                                            try {
                                                await navigator.clipboard.writeText(
                                                    owner
                                                );
                                                setCopied(true);
                                            } catch {
                                                setCopied(false);
                                            }
                                        }}
                                    >
                                        {copied ? "Copied" : "Copy"}
                                    </button>
                                </div>
                                <code>{owner}</code>
                                <div className="row small">
                                    <span>
                                        {view.balance !== undefined
                                            ? amount(view.balance)
                                            : "OUSD balance"}
                                    </span>
                                    <button
                                        className="link"
                                        disabled={locked}
                                        onClick={visit.refresh}
                                    >
                                        Refresh
                                    </button>
                                </div>
                            </div>
                        )}
                        {view.funding && (
                            <p className="small">
                                Send OUSD on Tempo to your address above.
                                Refresh after the transfer arrives.
                            </p>
                        )}
                        {buyer && (
                            <>
                                <div className="row">
                                    <span>Payment</span>
                                    <strong>0.02 OUSD</strong>
                                </div>
                                <p className="small">
                                    Real funds. A network fee applies.
                                </p>
                            </>
                        )}
                    </section>
                    {buyer && (
                        <section className="section">
                            <h3>Pay to</h3>
                            <code>{RECIPIENT}</code>
                        </section>
                    )}
                    {grant ? (
                        <section className="section">
                            <div className="row">
                                <h3>Luna Luna limit</h3>
                                <strong>{amount(grant.remaining)}</strong>
                            </div>
                            <p className="small">
                                Remaining for lemonade and network fees until{" "}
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
                                    visit.revoke();
                                }}
                            >
                                Remove allowance
                            </button>
                        </section>
                    ) : (
                        buyer &&
                        !view.checking && (
                            <section className="section">
                                <label className="opt">
                                    <input
                                        type="checkbox"
                                        checked={allow}
                                        disabled={locked}
                                        onChange={(e) =>
                                            setAllow(e.target.checked)
                                        }
                                    />
                                    Allow up to 10¢ in Luna Luna
                                </label>
                                <p className="small">
                                    {allow
                                        ? "This drink and later lemonade orders can charge automatically for 15 minutes during this visit. The 10¢ cap includes fees."
                                        : "One payment only. Ask me again next time."}
                                </p>
                            </section>
                        )
                    )}
                    {receipt && (
                        <a
                            href={"https://explore.tempo.xyz/tx/" + receipt}
                            rel="noopener noreferrer"
                            target="_blank"
                        >
                            View transaction
                        </a>
                    )}
                    <div className="funding-help">
                        <a
                            href="https://wallet.tempo.xyz"
                            rel="noopener noreferrer"
                            target="_blank"
                        >
                            Open Tempo Wallet
                        </a>
                    </div>
                </div>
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
                    ) : view.checking ? (
                        <ActionButton onClick={visit.retry}>
                            Check payment
                        </ActionButton>
                    ) : buyer ? (
                        <ActionButton
                            $variant="white"
                            onClick={() => visit.confirm(allow && !grant)}
                        >
                            {grant
                                ? "Pay 2¢ from limit"
                                : allow
                                ? "Allow 10¢ and buy for 2¢"
                                : "Pay 2¢ with Tempo"}
                        </ActionButton>
                    ) : (
                        <ActionButton $variant="white" onClick={visit.close}>
                            Done
                        </ActionButton>
                    )}
                    <div className="network">
                        <small>Tempo mainnet · OUSD</small>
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
        return <Sidebar view={view} visit={ref.current} />;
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
