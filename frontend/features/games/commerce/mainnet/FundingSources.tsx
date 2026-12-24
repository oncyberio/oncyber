import { useEffect, useRef } from "react";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base } from "@styles/tokens";
import { ChainMark, type ChainName } from "./ChainMark";
import { balanceText } from "./display";
import { relaySources } from "./relayFunding";
import { CHAIN } from "./terms";
import type { WalletPick } from "./useFundingSource";
import {
    NATIVE,
    STABLE,
    fundingAsset,
    type FundingKind,
} from "./fundingAssets";
import { fundingUnits, type FundingOption } from "./fundingOptions";

export const availableText = (units?: bigint) =>
    units == null
        ? "—"
        : units > 0n && units < 10_000n
        ? "<$0.01"
        : "$" + balanceText(units - (units % 10_000n));

export function WalletIcon({
    name,
    size = 28,
}: {
    name: string;
    size?: number;
}) {
    return name === "MetaMask" ? (
        <ChainMark name="metamask" size={size} />
    ) : name === "Phantom" ? (
        <img
            src="/images/icons/phantom.png"
            width={size}
            height={size}
            alt=""
            draggable={false}
        />
    ) : (
        <Icon name="wallet" size={size} />
    );
}

type Props = {
    walletName?: string;
    sourceId?: number;
    select(id: number, kind?: FundingKind): void;
    kind?: FundingKind;
    options?: FundingOption[];
    wallets?: WalletPick[];
    onWallet?(wallet: WalletPick): void;
    onAuto?(): void;
    methods?(): void;
    back(): void;
    amount: string;
    balances?: Readonly<Record<number, bigint>>;
};

// Source balances are six-decimal token units. Only a wallet review can
// verify current funds and fees. Never switch a selected source as they load.
export function FundingSources({
    walletName,
    sourceId,
    options = [],
    wallets = [],
    kind = STABLE,
    methods,
    onWallet,
    onAuto,
    select,
    back,
    balances,
    amount,
}: Props) {
    const menu = useRef<HTMLDivElement>(null);
    const needed = fundingUnits(amount);
    const available = (id: number) => {
        const units = balances?.[id];
        return typeof units === "bigint" && units >= 0n ? units : undefined;
    };
    const covers = (units?: bigint) =>
        units !== undefined &&
        (needed === undefined ? units > 0n : units >= needed);
    // List priced, affordable currencies together in the same order as
    // the recommendation. Keep unpriced networks reachable for review.
    const priced = options.filter((o) => o.id !== CHAIN && !o.blocked);
    const networks = relaySources
        .filter(
            ({ id }) => !priced.some((o) => o.id === id && o.kind === STABLE)
        )
        .sort((a, b) => {
            const left = available(a.id) ?? -1n;
            const right = available(b.id) ?? -1n;
            return left === right ? 0 : left > right ? -1 : 1;
        });
    useEffect(() => {
        const current = menu.current;
        (
            current?.querySelector<HTMLButtonElement>(
                '[aria-checked="true"]'
            ) || current?.querySelector("button")
        )?.focus({ preventScroll: true });
    }, []);
    function row(
        id: number,
        name: string,
        mark?: ChainName,
        native?: FundingOption
    ) {
        const units = native?.available ?? available(id);
        const option =
            native ?? options.find((o) => o.id === id && o.kind === STABLE);
        const checked = id === sourceId && kind === (native ? NATIVE : STABLE);
        const display = availableText(units);
        const asset = native && fundingAsset(id, NATIVE);
        const label = asset ? name + " · " + asset.symbol : name;
        return (
            <button
                key={id + (native ? "-native" : "-stable")}
                className="route-row link"
                type="button"
                role="menuitemradio"
                aria-label={label}
                aria-description={
                    units === undefined ? undefined : display + " available"
                }
                aria-checked={checked}
                onClick={() => (native ? select(id, NATIVE) : select(id))}
            >
                {mark ? (
                    <ChainMark name={mark} size={26} />
                ) : (
                    <WalletIcon name={name} size={26} />
                )}
                <span className="route-text">
                    {label}
                    {!native &&
                        priced.some(
                            (o) => o.id === id && o.kind === NATIVE
                        ) && <small>USDC</small>}
                </span>
                {checked && <Icon name="check" size={17} />}
                {balances && (
                    <span
                        className="available"
                        data-covered={
                            (!option?.blocked && covers(units)) || undefined
                        }
                    >
                        {display}
                    </span>
                )}
            </button>
        );
    }
    return (
        <Menu
            className="networks"
            ref={menu}
            role="menu"
            aria-label="Funding source"
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    back();
                    return;
                }
                const rows = Array.from(
                    menu.current.querySelectorAll("button")
                );
                const i = rows.findIndex(
                    (item) => item === document.activeElement
                );
                const target = {
                    ArrowDown: i + 1,
                    ArrowUp: i - 1,
                    Home: 0,
                    End: rows.length - 1,
                }[event.key];
                if (target == null) return;
                event.preventDefault();
                rows[(target + rows.length) % rows.length].focus();
            }}
        >
            {onAuto && (
                <button
                    className="route-row link"
                    type="button"
                    role="menuitem"
                    onClick={onAuto}
                >
                    <Icon name="refresh" size={18} /> Choose automatically
                </button>
            )}
            {wallets.map((w) => (
                <button
                    key={w.providerId + w.address}
                    className="route-row link"
                    type="button"
                    role="menuitem"
                    onClick={() => onWallet(w)}
                >
                    <WalletIcon name={w.name} size={26} />
                    <span className="route-text">
                        {w.name}
                        {w.providerId === "solana" ? " · Solana" : ""}
                        <small>
                            {w.address.slice(0, 6)}…{w.address.slice(-4)}
                        </small>
                    </span>
                    <Icon name="forward" size={16} />
                </button>
            ))}
            {methods && (
                <button
                    className="route-row link"
                    type="button"
                    role="menuitem"
                    onClick={methods}
                >
                    <Icon name="wallet" size={22} /> Card or another wallet
                </button>
            )}
            {walletName &&
                row(
                    CHAIN,
                    walletName,
                    walletName === "MetaMask" ? "metamask" : undefined
                )}
            <p className="section" role="presentation">
                {walletName ? "Other networks" : "Networks"}
            </p>
            {priced.map((option) => {
                const { id, kind } = option;
                const { name } = fundingAsset(id, kind);
                return row(
                    id,
                    name,
                    name,
                    kind === NATIVE ? option : undefined
                );
            })}
            {networks.map(({ id, name }) => row(id, name, name))}
        </Menu>
    );
}

const Menu = styled.div`
    .available {
        color: var(--oc-muted);
        font-variant-numeric: tabular-nums;
        font-size: ${base.font.size.body}px;
        text-align: right;
        max-width: 46%;
        overflow-wrap: anywhere;
    }
    .available[data-covered] {
        color: var(--oc-ink);
        font-weight: ${base.font.weight.medium};
    }
    button[aria-checked="true"] > svg:last-of-type:not(:first-child) {
        color: ${base.color.selectionEnd};
    }
    @media (max-width: 350px), (max-height: 540px) {
        .available {
            font-size: ${base.font.size.md}px;
        }
    }
`;
