import { useEffect, useState } from "react";
import styled from "styled-components";
import { ActionButton } from "@styles/brand";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { AccountWallet } from "@features/games/commerce/accountWallet";
import type { PendingCheckout } from "@features/games/commerce/mainnet/CheckoutProfile";
import { baseTokens as base } from "@styles/tokens";
import { OncyberMark } from "@features/games/commerce/mainnet/CheckoutBrand";
import Icon from "./Icon";

export function WalletCard({
    view,
    manage,
    pending,
    returnToCheckout,
}: {
    view: AccountWallet;
    manage?: () => void;
    pending?: PendingCheckout;
    returnToCheckout: () => void;
}) {
    const { t } = useCyberTranslation();
    const { address, payer, failed, checking, amount, loading, spendable } =
        view;
    const label = view.mainnet ? t("Balance") : t("Wallet");
    const canRefresh = failed || !!spendable || (!view.mainnet && !!payer);
    const [copied, setCopied] = useState<"ok" | "manual">();
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(undefined), 3000);
        return () => clearTimeout(timer);
    }, [copied]);
    const copy = async () => {
        if (!payer) return;
        try {
            await navigator.clipboard.writeText(payer.address);
            setCopied("ok");
        } catch {
            setCopied("manual");
        }
    };
    return (
        <Card className="account-wallet" aria-label={label}>
            <div className="wallet-top">
                <strong>
                    {view.mainnet ? (
                        <OncyberMark size={22} />
                    ) : (
                        <Icon name="wallet" size={19} />
                    )}
                    {label}
                </strong>
                {!view.mainnet && <span>{t("Tempo testnet")}</span>}
            </div>
            <div className="wallet-info">
                <span className="wallet-value" role="status">
                    {amount ? (
                        <bdi>{amount}</bdi>
                    ) : spendable ? (
                        <>
                            <bdi>{spendable}</bdi> {t("available in game")}
                        </>
                    ) : failed ? (
                        t("Balance unavailable")
                    ) : loading ? (
                        t("Checking balance…")
                    ) : (
                        t("No wallet connected")
                    )}
                </span>
                {!view.mainnet && payer && (
                    <button
                        type="button"
                        className="wallet-copy"
                        onClick={copy}
                        aria-label={t("Copy wallet address")}
                        title={payer.address}
                    >
                        <bdi>{address}</bdi>
                        <Icon
                            name={copied === "ok" ? "check" : "copy"}
                            size={16}
                        />
                    </button>
                )}
            </div>
            {copied && (
                <div className="wallet-feedback" role="status">
                    {copied === "ok" ? (
                        t("Address copied")
                    ) : (
                        <bdi>{payer?.address}</bdi>
                    )}
                </div>
            )}
            <div className="wallet-actions">
                {pending ? (
                    <button
                        type="button"
                        className="pending-checkout"
                        data-account-item
                        onClick={returnToCheckout}
                        aria-label={`${t("Return to checkout")}, ${
                            pending.name
                        }, ${t("Pending")}`}
                    >
                        <img
                            src={pending.image}
                            alt=""
                            width="36"
                            height="36"
                        />
                        <span>
                            <strong>{pending.name}</strong>
                            <small>{t("Pending")}</small>
                        </span>
                        <Icon name="forward" size={16} />
                    </button>
                ) : spendable ? (
                    <span className="wallet-feedback">
                        {t("Payments are paused on this preview.")}
                    </span>
                ) : manage ? (
                    <ActionButton
                        data-account-item
                        $shape="pill"
                        onClick={manage}
                    >
                        {view.mainnet || payer || failed || loading
                            ? t("Manage wallet")
                            : t("Set up wallet")}
                        <Icon name="forward" size={16} />
                    </ActionButton>
                ) : null}
                {canRefresh && (
                    <button
                        className="refresh-wallet"
                        type="button"
                        disabled={checking || loading}
                        aria-label={t("Refresh balance")}
                        title={t("Refresh balance")}
                        onClick={view.refresh}
                    >
                        <Icon name="refresh" size={18} />
                    </button>
                )}
            </div>
        </Card>
    );
}

const Card = styled.section`
    margin-bottom: 24px;
    border-radius: var(--oc-radius-inset);
    border: 1px solid var(--oc-line-strong);
    background: var(--oc-surface);
    padding: 14px 16px 16px;
    display: grid;
    gap: 12px;
    .wallet-top,
    .wallet-info,
    .wallet-actions,
    .wallet-top strong,
    button {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    .wallet-top,
    .wallet-info,
    .wallet-actions {
        justify-content: space-between;
        flex-wrap: wrap;
    }
    .wallet-top strong {
        font-weight: 500;
        font-size: 15px;
    }
    .wallet-top span {
        color: var(--oc-muted);
        font: 10px/1.5 var(--oc-mono);
        text-transform: uppercase;
        letter-spacing: 0.04em;
    }
    .wallet-info {
        min-height: 40px;
    }
    .wallet-value {
        color: var(--oc-secondary);
        font-size: 14px;
        overflow-wrap: anywhere;
    }
    .wallet-value bdi {
        color: var(--oc-ink);
        font: 500 26px/1.25 var(--oc-font);
        font-variant-numeric: tabular-nums;
    }
    .wallet-copy,
    .refresh-wallet {
        background: transparent;
        color: var(--oc-secondary);
        border: 0;
        border-radius: var(--oc-radius-control);
        min-height: 40px;
        justify-content: center;
    }
    button.wallet-copy,
    .wallet-feedback {
        font: 12px/1.5 var(--oc-mono);
        padding: 0 4px;
        overflow-wrap: anywhere;
    }
    .wallet-actions button {
        font-size: 14px;
    }
    .wallet-actions:empty {
        display: none;
    }
    .pending-checkout {
        flex: 1;
        min-width: 0;
        padding: 4px;
        text-align: left;
        color: var(--oc-ink);
        background: transparent;
        border: 0;
        border-radius: var(--oc-radius-inset);
        img {
            border-radius: var(--oc-radius-inset);
            object-fit: contain;
            background: var(--oc-panel);
        }
        span {
            flex: 1;
            display: grid;
            min-width: 0;
        }
        strong {
            font-weight: ${base.font.weight.medium};
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        small {
            color: var(--oc-secondary);
            font-size: ${base.font.size.sm}px;
        }
        &:hover {
            background: var(--oc-hover);
        }
    }
    .refresh-wallet {
        width: 40px;
        border: 1px solid var(--oc-line);
        border-radius: 50%;
    }
    .wallet-copy:hover,
    .refresh-wallet:hover {
        background: var(--oc-hover);
        color: var(--oc-ink);
    }
    .refresh-wallet:disabled {
        opacity: 0.55;
    }
`;
