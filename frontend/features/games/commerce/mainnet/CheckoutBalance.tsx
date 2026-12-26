import Icon from "@features/landing-carousel/components/Icon";
import { OncyberMark } from "./CheckoutBrand";

// When funding is the primary action, the balance is read-only.
export function CheckoutBalance({
    displayBalance,
    received,
    gameWallet = true,
    locked,
    checking = false,
    lowBalance = false,
    addFunds,
    onRetry,
}: {
    displayBalance: string;
    received?: string;
    gameWallet?: boolean;
    locked: boolean;
    checking?: boolean;
    lowBalance?: boolean;
    addFunds(): void;
    onRetry?(): void;
}) {
    const BalanceRow = lowBalance || checking ? "div" : "button";
    return (
        <div className="pay-source">
            <BalanceRow
                className="line"
                {...(BalanceRow === "button"
                    ? {
                          type: "button" as const,
                          "aria-label": "Add funds",
                          "aria-describedby": "checkout-balance",
                          title: "Add funds",
                          disabled: locked,
                          onClick: addFunds,
                      }
                    : {})}
            >
                <span>
                    {received ? (
                        <span role="status">
                            <Icon name="check" size={18} />
                            {received}
                        </span>
                    ) : gameWallet ? (
                        <>
                            <OncyberMark size={24} />
                            Balance
                        </>
                    ) : (
                        <>
                            <Icon name="wallet" size={20} />
                            Wallet balance
                        </>
                    )}
                </span>
                <span className="add">
                    <span id="checkout-balance" aria-live="polite">
                        {displayBalance}
                    </span>
                    {BalanceRow === "button" && (
                        <Icon name="plus" size={28} strokeWidth={2} />
                    )}
                </span>
            </BalanceRow>
            {onRetry && (
                <button
                    type="button"
                    className="link retry-balance"
                    aria-label="Retry balance"
                    disabled={locked || checking}
                    onClick={onRetry}
                >
                    <Icon name="refresh" size={16} />
                </button>
            )}
        </div>
    );
}
