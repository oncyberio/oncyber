import Icon from "@features/landing-carousel/components/Icon";
import { balanceText } from "./display";
import { Activity } from "./Activity";
import { canSweep, parseAmount } from "./personal";
import { amount, decimalAmount } from "./terms";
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
    deadlinePassed: boolean;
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
    deadlinePassed,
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
    const network =
        embedded || (!owner && view.embeddedAvailable)
            ? "Game wallet · Tempo mainnet"
            : "Tempo mainnet";
    const recipient = (to: string) => (
        <div className="destination">
            <p>
                <Icon name="wallet" size={16} /> Personal wallet on Tempo
            </p>
            <code dir="ltr">{to}</code>
        </div>
    );
    if (!owner && view.embeddedAvailable)
        return main(
            "Game wallet",
            network,
            <div className="group">
                <div className="line">
                    <span>Spending wallet</span>
                    <span className="suffix">
                        {view.busy ? "Verifying…" : "Unavailable"}
                    </span>
                </div>
            </div>,
            "Try again",
            visit.init
        );
    if (!owner)
        return main(
            "Tempo wallet",
            "See your balance, add funds or cash out.",
            null,
            "Continue with Tempo",
            () => visit.connect(false)
        );
    if (stage === "link")
        return main(
            "Link personal wallet",
            "Choose where to receive OUSD on Tempo.",
            <div className="destination">
                <p>
                    Sign a message in your browser wallet. This verifies your
                    address without giving Oncyber permission to spend.
                </p>
                <p>This device remembers your wallet for 30 days.</p>
            </div>,
            "Link personal wallet",
            transfer.link
        );
    if (stage === "activity" && record) {
        const { status, payment, quote: q } = record;
        const complete = status === "verified";
        const check = status === "pending";
        const interrupted = !complete && !view.busy;
        return main(
            complete
                ? "Sent to your wallet"
                : interrupted
                ? "Check transfer"
                : "Transfer in progress",
            amount(q.units) + " · Tempo mainnet",
            <>
                {recipient(q.to)}
                {!complete && !interrupted && !payment && (
                    <p className="transfer-hint">
                        {embedded
                            ? "Confirm in your game wallet"
                            : "Confirm in Tempo"}
                    </p>
                )}
                {interrupted && (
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
                {!embedded && interrupted && (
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
                {interrupted && deadlinePassed && (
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
            check ? transfer.check : visit.back
        );
    }
    if (stage === "review" && quote) {
        return main(
            deadlinePassed ? "Update review" : "Review cash-out",
            deadlinePassed ? "Your fee estimate expired." : network,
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
                    {deadlinePassed
                        ? "Refresh to check the amount and fee again. Nothing has been sent."
                        : embedded
                        ? "Transfers are final. Only OUSD on Tempo."
                        : "Transfers are final. Confirm the details in Tempo."}
                </p>
            </>,
            deadlinePassed ? "Refresh estimate" : "Send " + amount(quote.units),
            deadlinePassed
                ? () => transfer.review(value === "max" ? "max" : quote.units)
                : transfer.send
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
                        <bdi>
                            {balanceText(view.personal.reviewedBalance) +
                                " OUSD"}
                        </bdi>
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
        const shortfall =
            !automatic &&
            balance !== undefined &&
            (quantity === "max" ? balance === 0n : quantity >= balance);
        const next = () => {
            if (quantity && !shortfall && !locked)
                void transfer.review(quantity);
        };
        const shown = value === "max" ? "Max" : value;
        return main(
            automatic ? "Keep in wallet" : "Cash out",
            balance != null
                ? balanceText(balance) + " OUSD available"
                : network,
            <>
                <div className="entry">
                    <input
                        value={shown}
                        inputMode="decimal"
                        enterKeyHint="next"
                        autoComplete="off"
                        aria-label={
                            automatic ? "Amount to keep" : "Amount to cash out"
                        }
                        aria-describedby="amount-hint"
                        aria-invalid={shortfall || undefined}
                        placeholder="0.00"
                        disabled={locked}
                        maxLength={19}
                        style={{
                            width:
                                Math.max(3, (shown || "0.00").length - 0.5) +
                                "ch",
                        }}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => {
                            if (
                                e.key === "Enter" &&
                                !e.nativeEvent.isComposing
                            ) {
                                e.preventDefault();
                                if (!e.repeat) next();
                            }
                        }}
                        onChange={(e) => {
                            const v = e.target.value
                                .replace(",", ".")
                                .replace(/^\./, "0.")
                                .replace(/^0+(?=\d)/, "");
                            if (/^\d{0,12}(\.\d{0,6})?$/.test(v)) change(v);
                        }}
                    />
                    <span>OUSD</span>
                </div>
                {!automatic && (
                    <div className="shortcuts">
                        {[25, 50, 100].map((percent) => {
                            const part =
                                percent === 100
                                    ? "max"
                                    : balance &&
                                      (balance * BigInt(percent)) / 100n;
                            const text =
                                part === "max"
                                    ? part
                                    : part
                                    ? decimalAmount(part)
                                    : "";
                            return (
                                <button
                                    key={percent}
                                    type="button"
                                    className="link"
                                    disabled={locked || !text || balance === 0n}
                                    aria-pressed={value === text}
                                    onClick={() => text && change(text)}
                                >
                                    {percent === 100 ? "Max" : percent + "%"}
                                </button>
                            );
                        })}
                    </div>
                )}
                {recipient(wallet.address)}
                <p id="amount-hint" aria-live="polite">
                    {automatic
                        ? "Keep this much in Tempo. You’ll review the transfer limit next."
                        : shortfall
                        ? balance === 0n
                            ? "Add OUSD to your wallet before cashing out."
                            : "Choose Max to leave room for the fee."
                        : quantity === "max"
                        ? "We’ll reserve enough for the estimated fee."
                        : "You’ll review the amount and fee before sending."}
                </p>
            </>,
            "Review " + (automatic ? "auto cash-out" : "transfer"),
            next,
            !quantity || !!shortfall
        );
    }
    return main(
        balance === undefined
            ? "Wallet balance"
            : balanceText(balance) + " OUSD",
        network,
        <>
            <div className="group">
                <details>
                    <summary className="line">
                        <span>Spending wallet</span>
                        <span className="suffix">
                            <bdi>{short(owner)}</bdi>
                            <Icon name="chevron" size={16} />
                        </span>
                    </summary>
                    <div className="expanded">
                        <code dir="ltr">{owner}</code>
                        {!embedded &&
                            !view.embeddedAvailable &&
                            !grant &&
                            !sweep && (
                                <button
                                    className="link"
                                    type="button"
                                    disabled={locked}
                                    onClick={visit.disconnect}
                                >
                                    Disconnect
                                </button>
                            )}
                    </div>
                </details>
                {wallet && (
                    <details>
                        <summary className="line">
                            <span>Personal wallet</span>
                            <span className="suffix">
                                <bdi>{short(wallet.address)}</bdi>
                                <Icon name="chevron" size={16} />
                            </span>
                        </summary>
                        <div className="expanded">
                            <code dir="ltr">{wallet.address}</code>
                            {!sweep && (
                                <button
                                    className="link"
                                    type="button"
                                    disabled={locked}
                                    onClick={transfer.unlink}
                                >
                                    Unlink personal wallet
                                </button>
                            )}
                        </div>
                    </details>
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
                {record &&
                    record.status !== "verified" &&
                    row(
                        "Check transfer",
                        transfer.activity,
                        amount(record.quote.units)
                    )}
                <Activity
                    account={view.account}
                    owner={owner}
                    receipt={view.receipt}
                    lastTransfer={
                        record?.status === "verified" &&
                        row(
                            "Last transfer",
                            transfer.activity,
                            amount(record.quote.units)
                        )
                    }
                />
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
        </>,
        "Add funds",
        fund
    );
}
