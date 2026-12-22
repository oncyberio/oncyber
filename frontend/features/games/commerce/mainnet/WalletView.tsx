import Icon from "@features/landing-carousel/components/Icon";
import { canSweep, parseAmount } from "./personal";
import { amount } from "./terms";
import { MAX_FEE, SWEEP_CAP } from "./sweep";
import type { MainnetVisit, State } from "./visit";

const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);

type Input = {
    view: State;
    visit: MainnetVisit;
    locked: boolean;
    value: string;
    change: (value: string) => void;
    fund: () => void;
};

// Wallet navigation is entirely host-owned. No addresses, markup or
// instructions come from a game, including in a transfer review.
export function walletView({
    view,
    visit,
    locked,
    value,
    change,
    fund,
}: Input) {
    const { balance, owner, embedded, grant } = view;
    const { wallet, stage, record, quote, keep, sweep } = view.personal || {};
    const transfer = visit.personal;
    const row = (label: string, run: () => void, hint?: string) => (
        <button type="button" className="line" onClick={run} disabled={locked}>
            <span>{label}</span>
            <span className="suffix">
                {hint}
                <Icon name="arrow" size={16} />
            </span>
        </button>
    );
    const main = (
        title: string,
        sub: string,
        body: React.ReactNode,
        label: string,
        run: () => void,
        disabled = false
    ) => ({ title, sub, body, action: { label, run, disabled }, stage });
    const network = embedded ? "Game wallet · Tempo mainnet" : "Tempo mainnet";
    const recipient = (to: string) => (
        <div className="destination">
            <p>Personal wallet on Tempo</p>
            <code>{to}</code>
        </div>
    );
    if (!owner)
        return main(
            "Your wallet",
            "Hold OUSD on Tempo to play across Oncyber.",
            view.embeddedAvailable ? (
                <div className="group">
                    {row("Use a game wallet", visit.chooseEmbedded, "Privy")}
                </div>
            ) : null,
            "Continue with Tempo",
            () => visit.connect(false)
        );
    if (stage === "link")
        return main(
            "Link personal wallet",
            "Connect the wallet that will receive your OUSD on Tempo.",
            <div className="destination">
                <p>
                    Sign a message to prove you control the receiving address.
                    This gives Oncyber no permission to spend from it.
                </p>
                <p>
                    Use a browser wallet you control. The link stays on this
                    device for 30 days.
                </p>
            </div>,
            "Link personal wallet",
            transfer.link
        );
    if (stage === "activity" && record) {
        const { status, payment, quote: q } = record;
        const complete = status === "verified";
        const check = status === "pending";
        const acknowledge = !complete && Date.now() - record.started >= 120000;
        return main(
            complete ? "Sent to your wallet" : "Check transfer",
            amount(q.units) + " · Tempo mainnet",
            <>
                {recipient(q.to)}
                {!complete && (
                    <p>
                        It may still settle. Check your activity before sending
                        again.
                    </p>
                )}
                {payment && (
                    <div className="links">
                        <a
                            target="_blank"
                            rel="noopener noreferrer"
                            href={
                                "https://explore.tempo.xyz/tx/" +
                                payment.transaction
                            }
                        >
                            View transaction <Icon name="arrow" size={16} />
                        </a>
                    </div>
                )}
                {!embedded && !complete && (
                    <div className="links">
                        <a
                            target="_blank"
                            rel="noopener noreferrer"
                            href="https://wallet.tempo.xyz"
                        >
                            Open Tempo Wallet <Icon name="arrow" size={16} />
                        </a>
                    </div>
                )}
                {acknowledge && (
                    <button
                        className="link"
                        disabled={locked}
                        onClick={transfer.acknowledge}
                    >
                        I checked activity · Dismiss
                    </button>
                )}
            </>,
            check ? "Check transfer" : "Back to wallet",
            check ? transfer.check : transfer.back
        );
    }
    if (stage === "review" && quote) {
        return main(
            "Review cash-out",
            network,
            <>
                <div className="transfer-amount">{amount(quote.units)}</div>
                {recipient(quote.to)}
                <div className="breakdown">
                    <p>
                        From <bdi>{short(owner)}</bdi>
                    </p>
                    <p>
                        Fee reserve <bdi>{amount(quote.fee)}</bdi>
                    </p>
                </div>
                <p>
                    Transfers are final.{" "}
                    {embedded
                        ? "Only OUSD on Tempo."
                        : "Check the final fee in Tempo."}
                </p>
            </>,
            "Send " + amount(quote.units),
            transfer.send
        );
    }
    if (stage === "consent" && wallet && keep) {
        return main(
            "Auto cash-out",
            "Keep " + amount(keep) + " in Tempo.",
            <>
                <div className="breakdown">
                    <p>
                        From Tempo <bdi>{short(owner)}</bdi>
                    </p>
                    <p>
                        Current balance{" "}
                        <bdi>{amount(view.personal.reviewedBalance)}</bdi>
                    </p>
                </div>
                {recipient(wallet.address)}
                <p>
                    Send excess funds, including new deposits, every 20 seconds
                    while you play. Stop anytime in Wallet.
                </p>
                <p>
                    {amount(SWEEP_CAP)} total over 15 minutes, including fees of
                    up to {amount(MAX_FEE)} per transfer.
                </p>
            </>,
            "Allow for 15 minutes",
            transfer.enable
        );
    }
    if ((stage === "amount" || stage === "keep") && wallet) {
        const automatic = stage === "keep";
        const quantity = value === "max" ? "max" : parseAmount(value);
        return main(
            automatic ? "Keep in wallet" : "Cash out",
            balance != null ? amount(balance) + " available" : network,
            <>
                <div className="entry">
                    <input
                        value={value === "max" ? "Max" : value}
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={
                            automatic ? "Amount to keep" : "Amount to cash out"
                        }
                        placeholder="0.00"
                        disabled={locked}
                        maxLength={19}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                            const v = e.target.value.replace(",", ".");
                            if (/^\d{0,12}(\.\d{0,6})?$/.test(v)) change(v);
                        }}
                    />
                    <span>OUSD</span>
                    {!automatic && (
                        <button
                            className="link max"
                            disabled={locked}
                            onClick={() => change("max")}
                        >
                            Max
                        </button>
                    )}
                </div>
                {recipient(wallet.address)}
                {automatic ? (
                    <p>
                        Choose the balance to keep. Transfers run only during
                        this visit. You’ll review the limit before turning it
                        on.
                    </p>
                ) : (
                    <p>
                        {quantity === "max"
                            ? "We’ll reserve enough for the estimated fee."
                            : "Only OUSD on Tempo can be sent here."}
                    </p>
                )}
            </>,
            "Review " + (automatic ? "auto cash-out" : "transfer"),
            () => quantity && transfer.review(quantity),
            !quantity
        );
    }
    return main(
        balance === undefined ? "Your wallet" : amount(balance),
        network,
        <>
            <div className="group">
                <div className="line">
                    <span>Spending wallet</span>
                    <button
                        type="button"
                        aria-label="Refresh balance"
                        className="link refresh"
                        disabled={locked}
                        onClick={visit.refresh}
                    >
                        <bdi>{short(owner)}</bdi>
                        <Icon name="refresh" size={16} />
                    </button>
                </div>
                {row(
                    "Cash out",
                    () => {
                        change("");
                        transfer.start();
                    },
                    wallet ? short(wallet.address) : "Personal wallet"
                )}
                {record &&
                    row(
                        record.status === "verified"
                            ? "Last transfer"
                            : "Check transfer",
                        transfer.activity,
                        amount(record.quote.units)
                    )}
                {wallet &&
                    !sweep &&
                    view.automaticAvailable &&
                    canSweep() &&
                    !embedded &&
                    row(
                        "Auto cash-out",
                        () => {
                            change("10");
                            transfer.keep();
                        },
                        "Off"
                    )}
            </div>
            {sweep && (
                <div className="limit">
                    <span>Auto cash-out · {short(sweep.to)}</span>
                    <p>
                        Keep {amount(sweep.keep)} · {amount(sweep.remaining)}{" "}
                        left until{" "}
                        {new Date(sweep.expires * 1000).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                        })}
                    </p>
                    <button
                        className="link"
                        disabled={locked}
                        onClick={transfer.disable}
                    >
                        Stop auto cash-out
                    </button>
                </div>
            )}
            {!sweep && (
                <div className="links">
                    {wallet && (
                        <button
                            className="link"
                            disabled={locked}
                            onClick={transfer.unlink}
                        >
                            Unlink personal wallet
                        </button>
                    )}
                    {!grant && (
                        <button
                            className="link"
                            disabled={locked}
                            onClick={visit.disconnect}
                        >
                            Disconnect
                        </button>
                    )}
                </div>
            )}
        </>,
        "Add funds",
        fund
    );
}
