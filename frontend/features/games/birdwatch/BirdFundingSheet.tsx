import {
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { PadOr } from "@features/controller/PadGlyph";
import { ActionButton } from "../interface/gameControls";
import { Sheet } from "../commerce/mainnet/checkoutStyle";
import {
    CheckoutProfile,
    type PendingCheckout,
} from "../commerce/mainnet/CheckoutProfile";
import {
    useFundingPanel,
    type FundingRoute,
} from "../commerce/mainnet/RelayPanel";
import { useFundingBalance } from "../commerce/mainnet/useFundingBalance";
import type { FundingProfile } from "../commerce/mainnet/useFundingSource";
import type {
    BirdFundingAccess,
    MainnetVisit,
} from "../commerce/mainnet/visit";

export type BirdDeposit = BirdFundingAccess & {
    owner: string;
    balance: bigint;
};

function fundingError(code: unknown) {
    switch (code) {
        case "source-changed":
        case "account":
            return "Your wallet changed. Check the payment method.";
        case "source-funds":
            return "Choose a payment method with enough funds.";
        case "inactive":
            return "Come back to this page and check your balance.";
        case "wallet-review":
            return "Select the wallet again to continue.";
        case "cancelled":
            return "Transfer cancelled.";
        case "network":
            return "Check the network in your wallet.";
        default:
            return "Check your balance before trying again.";
    }
}

// Borrow the same source picker and balance watcher as lemonade. This
// screen can only add funds. Returning always requires a fresh bird quote.
export function BirdFundingSheet({
    source,
    account,
    profile,
    item,
    brand,
    consoleLayout,
    back,
    close,
}: {
    source: BirdDeposit;
    account?: string;
    profile?: FundingProfile;
    item?: PendingCheckout;
    /** Who sells what it is for, at the top. */
    brand?: ReactNode;
    consoleLayout?: boolean;
    back: (preserveDraft: boolean, received?: bigint) => void;
    close: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const task = useRef<AbortController>();
    const [draft, change] = useState<FundingRoute>({
        owner: source.owner,
        amount: "5",
    });
    const [busy, setBusy] = useState<string>();
    const [error, warn] = useState<string>();
    const [sent, setSent] = useState(false);
    const [balance, setBalance] = useState(source.balance);
    const reader = useMemo(() => {
        let reading: Promise<void>;
        const read = () => {
            if (!reading)
                reading = source
                    .readBalance()
                    .then(setBalance)
                    .finally(() => {
                        reading = undefined;
                    });
            return reading;
        };
        return {
            peekBalance: () => {
                void read().catch(() => {});
            },
            refresh: async () => {
                warn(undefined);
                try {
                    await read();
                } catch {
                    warn("Couldn’t check your balance. Try again.");
                }
            },
        };
    }, [source]);
    const increase = useFundingBalance(
        true,
        { open: true, owner: source.owner, balance, busy },
        reader
    );
    const locked = !!busy || !!increase;
    useEffect(() => {
        if (increase && !busy) back(false, increase);
    }, [increase, busy, back]);
    useEffect(() => () => task.current?.abort(), []);

    const addEmbeddedFunds: MainnetVisit["addEmbeddedFunds"] = async (
        direct
    ) => {
        if (locked || task.current || sent) return;
        const controller = (task.current = new AbortController());
        const { signal } = controller;
        // A wallet prompt can outlive the request. Never offer a second
        // payment from this picker when the first result is unknown.
        const stopped = new Promise<never>((_, reject) => {
            signal.addEventListener(
                "abort",
                () => reject(Error("check-wallet")),
                { once: true }
            );
        });
        const timer = setTimeout(() => controller.abort(), 90000);
        warn(undefined);
        setBusy(direct ? "Confirm in wallet…" : "Adding funds…");
        try {
            await Promise.race([
                source.addEmbeddedFunds(signal, direct),
                stopped,
            ]);
            if (signal.aborted) return;
            setSent(true);
            reader.peekBalance();
        } catch (e) {
            if (
                signal.aborted ||
                e?.message === "check-wallet" ||
                e?.message === "pending"
            )
                setSent(true);
            else warn(fundingError(e?.message));
        } finally {
            clearTimeout(timer);
            task.current = undefined;
            setBusy(undefined);
        }
    };
    const panel = useFundingPanel(
        sent ? undefined : draft,
        (next) => {
            warn(undefined);
            if (next) change(next);
        },
        {
            account,
            embedded: true,
            walletFunding: source.walletFunding,
            embeddedFunding: source.embeddedFunding,
        },
        { ...reader, addEmbeddedFunds },
        locked,
        profile
    );
    const title = draft.receiving
        ? "Receive"
        : panel?.menu
        ? "Fund from"
        : "Add funds";
    const previous = () => {
        if (locked) return;
        if (panel?.menu) change({ ...draft, picking: false, receiving: false });
        else back(!sent && !draft.opened && !error);
    };
    useLayoutEffect(() => {
        const el = dialog.current;
        if (busy) el.show();
        else el.showModal();
        return () => el.close();
    }, [busy]);
    useLayoutEffect(() => {
        dialog.current.querySelector(".scroll")?.scrollTo?.(0, 0);
        dialog.current.querySelector("h2")?.focus({ preventScroll: true });
    }, [title]);
    return (
        <Sheet
            ref={dialog}
            aria-label="Add funds"
            data-game-overlay="purchase"
            data-funding
            data-console-checkout={consoleLayout || undefined}
            data-bridge={!!panel || undefined}
            onCancel={(e) => {
                e.preventDefault();
                previous();
            }}
            onClick={(e) => {
                if (e.target === dialog.current && !locked) close();
            }}
        >
            <aside>
                <header>
                    {brand ?? <span data-checkout-brand>Birds.app</span>}
                    {!busy && <CheckoutProfile account={account} item={item} />}
                    <button
                        type="button"
                        aria-label="Close"
                        disabled={locked}
                        onClick={close}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    <div className="content" key={title}>
                        <div className="hero">
                            <button
                                type="button"
                                className="link funding-back"
                                aria-label="Back"
                                disabled={locked}
                                onClick={previous}
                            >
                                <PadOr name="menu-back">
                                    <Icon name="back" size={20} />
                                </PadOr>
                            </button>
                            <h2 tabIndex={-1}>{title}</h2>
                        </div>
                        {sent ? (
                            <p role="status">
                                Waiting for your balance to update. Check your
                                wallet before adding more.
                            </p>
                        ) : (
                            panel?.body
                        )}
                    </div>
                </div>
                {!panel?.menu && (
                    <footer>
                        {error && <p role="alert">{error}</p>}
                        <div className="actions">
                            <ActionButton
                                key={panel?.actionKey}
                                data-main-action
                                $variant="white"
                                $shape={consoleLayout ? "pill" : undefined}
                                disabled={locked || panel?.disabled}
                                onClick={(e) => {
                                    if (e.detail < 2)
                                        void (sent
                                            ? reader.refresh()
                                            : panel.action.run());
                                }}
                            >
                                <span className="action-label">
                                    {busy ? (
                                        <span
                                            className="spinner"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <PadOr name="menu-select" />
                                    )}
                                    {busy ||
                                        panel?.action.label ||
                                        "Check balance"}
                                </span>
                            </ActionButton>
                        </div>
                        <div className="support">
                            <small>{panel?.helper}</small>
                        </div>
                    </footer>
                )}
            </aside>
        </Sheet>
    );
}
