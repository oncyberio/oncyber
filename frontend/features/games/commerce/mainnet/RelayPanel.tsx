import { useEffect, useRef, useState } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { ChainMark } from "./ChainMark";
import { relaySources, relayUrl, validRelayInput } from "./relayFunding";
import { CHAIN, hash, same } from "./terms";
import type { MainnetVisit, State } from "./visit";
import {
    acknowledgeWalletFunding,
    fundingWalletName,
    readFundingWallet,
    inspectWalletFunding,
    type FundingWallet,
} from "./walletFunding";
import { Panel } from "./fundingStyle";

// No order, game callback, or allowance crosses a funding boundary.
export type FundingRoute = {
    owner: string;
    sourceId?: number;
    amount: string;
    opened?: boolean;
    picking?: boolean;
};

const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);
const walletIcon = (name: string, size = 28) =>
    name === "MetaMask" ? (
        <ChainMark name="metamask" size={size} />
    ) : (
        <Icon name="wallet" size={size} />
    );

function DepositAddress({ owner }: { owner: string }) {
    const [copied, setCopied] = useState(false);
    const details = useRef<HTMLDetailsElement>(null);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2200);
        return () => clearTimeout(timer);
    }, [copied]);
    return (
        <div className="receive">
            <details ref={details}>
                <summary className="route-row">
                    <span className="side">To</span>
                    <ChainMark name="tempo" size={28} />
                    <span className="route-text">
                        OUSD on Tempo<small>{short(owner)}</small>
                    </span>
                    <Icon name="chevron" size={16} />
                </summary>
                <div className="address">
                    <code dir="ltr">{owner}</code>
                    <p>Only send OUSD on Tempo to this address.</p>
                </div>
            </details>
            <button
                type="button"
                className="link copy"
                aria-label={copied ? "Address copied" : "Copy Tempo address"}
                title={copied ? "Copied" : "Copy Tempo address"}
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(owner);
                        setCopied(true);
                    } catch {
                        if (details.current) details.current.open = true;
                    }
                }}
            >
                <Icon name={copied ? "check" : "copy"} size={17} />
            </button>
        </div>
    );
}

function SourceMenu({
    walletName,
    sourceId,
    select,
    back,
}: {
    walletName?: string;
    sourceId?: number;
    select(id: number): void;
    back(): void;
}) {
    const menu = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const current = menu.current;
        (
            current?.querySelector<HTMLButtonElement>(
                '[aria-checked="true"]'
            ) || current?.querySelector("button")
        )?.focus({ preventScroll: true });
    }, []);
    return (
        <div
            className="networks"
            ref={menu}
            role="menu"
            aria-label="Funding source"
            onKeyDown={(e) => {
                if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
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
                }[e.key];
                if (target == null) return;
                e.preventDefault();
                rows[(target + rows.length) % rows.length].focus();
            }}
        >
            {walletName && (
                <button
                    className="route-row link"
                    type="button"
                    role="menuitemradio"
                    aria-checked={sourceId === CHAIN}
                    onClick={() => select(CHAIN)}
                >
                    {walletIcon(walletName)}{" "}
                    <span className="route-text">
                        {walletName}
                        <small>OUSD on Tempo</small>
                    </span>
                    {sourceId === CHAIN && <Icon name="check" size={18} />}
                </button>
            )}
            <p className="section">
                <ChainMark name="usdc" size={18} />
                USDC via Relay
            </p>
            {relaySources.map(({ name, id }) => (
                <button
                    key={id}
                    className="route-row link"
                    type="button"
                    role="menuitemradio"
                    aria-label={name}
                    aria-checked={sourceId === id}
                    onClick={() => select(id)}
                >
                    <ChainMark name={name} size={26} />
                    <span className="route-text">{name}</span>
                    {sourceId === id && <Icon name="check" size={18} />}
                </button>
            ))}
        </div>
    );
}

function FundingAmount({
    amount,
    unit,
    change,
    disabled,
}: {
    amount: string;
    unit: string;
    change(value: string): void;
    disabled: boolean;
}) {
    const valid = validRelayInput(amount);
    return (
        <div className="money">
            <label className="value">
                <span>$</span>
                <input
                    aria-label={unit + " to send"}
                    autoComplete="off"
                    inputMode="decimal"
                    disabled={disabled}
                    value={amount}
                    placeholder="0"
                    aria-invalid={!valid}
                    aria-describedby={!valid ? "amount-error" : undefined}
                    style={{
                        width: Math.min(6, Math.max(1, amount.length)) + "ch",
                    }}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                        change(
                            e.target.value
                                .replace(",", ".")
                                .replace(/^\./, "0.")
                        )
                    }
                />
            </label>
            <div
                className="choices"
                role="group"
                aria-label={unit + " amounts"}
            >
                {["1", "5", "10", "15"].map((v) => (
                    <button
                        type="button"
                        className="link"
                        key={v}
                        disabled={disabled}
                        aria-pressed={valid && Number(v) === Number(amount)}
                        onClick={() => change(v)}
                    >
                        ${v}
                    </button>
                ))}
            </div>
            {!valid && (
                <p id="amount-error" role="status">
                    Enter $0.05 to $15 with up to two decimals.
                </p>
            )}
        </div>
    );
}

// Read only the account already shared with this origin. Account access and
// submitting an exact transfer are separate foreground actions.
export function useFundingPanel(
    draft: FundingRoute | undefined,
    change: (route: FundingRoute) => void,
    view: State,
    visit: MainnetVisit,
    disabled: boolean
) {
    const owner = draft?.owner;
    const [name, setName] = useState<string>();
    useEffect(() => {
        setName(owner && view.walletFunding ? fundingWalletName() : undefined);
    }, [owner, view.walletFunding]);
    const [source, setSource] = useState<{
        owner: string;
        wallet?: FundingWallet;
        error?: string;
        pending?: string;
    }>();
    const [connecting, setConnecting] = useState(false);
    const reading = useRef(0);
    const prompting = useRef(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const previousMenu = useRef(false);
    const sourceId = draft?.sourceId ?? (name ? CHAIN : undefined);
    const direct = sourceId === CHAIN;
    const menu = !!draft?.picking;
    const current = source?.owner === owner ? source : undefined;
    const connected = current?.wallet;
    const pending = direct && current?.pending;
    const sourceChain = relaySources.find((row) => row.id === sourceId);
    const read = async (connect: boolean) => {
        const id = ++reading.current;
        if (connect) {
            prompting.current = true;
            setConnecting(true);
        }
        try {
            const wallet = await readFundingWallet(connect);
            if (id !== reading.current) return;
            if (wallet && same(wallet.address, owner)) {
                setSource({
                    owner,
                    error: "Choose a different sending account.",
                });
                return;
            }
            const pending =
                wallet && (await inspectWalletFunding(owner, wallet.address));
            if (id !== reading.current) return;
            if (wallet && wallet.name !== name) setName(wallet.name);
            setSource({ owner, wallet, pending });
        } catch (error) {
            if (id === reading.current)
                setSource({
                    owner,
                    error:
                        error?.message === "storage"
                            ? "Storage unavailable. Choose another network."
                            : connect
                            ? "Couldn’t connect. Open your wallet and try again."
                            : undefined,
                });
        } finally {
            if (id === reading.current) {
                prompting.current = false;
                setConnecting(false);
            }
        }
    };
    useEffect(() => {
        if (!name || !direct || !owner) setSource(undefined);
        prompting.current = false;
        setConnecting(false);
        if (!name || !direct || !owner) return;
        const refresh = () => {
            if (!disabled && !prompting.current) void read(false);
        };
        refresh();
        window.addEventListener("focus", refresh);
        return () => {
            reading.current++;
            window.removeEventListener("focus", refresh);
        };
    }, [owner, name, direct, disabled]);
    useEffect(() => {
        if (previousMenu.current && !menu)
            trigger.current?.focus({ preventScroll: true });
        previousMenu.current = menu;
    }, [menu]);
    if (!draft) return;
    const { amount, opened } = draft;
    const locked = disabled || connecting;
    const select = (id?: number) =>
        change({ ...draft, sourceId: id, picking: false });
    const choose = () => change({ ...draft, picking: true });
    const href = relayUrl(owner, sourceId, amount);
    const notice =
        direct && pending
            ? "Check the previous transfer in your wallet."
            : direct && current?.error;
    const action = opened
        ? { label: "Check balance", run: visit.refresh }
        : pending
        ? {
              label: hash(pending) ? "Check transfer" : "I checked my wallet",
              run: async () => {
                  const id = ++reading.current;
                  prompting.current = true;
                  setConnecting(true);
                  try {
                      await acknowledgeWalletFunding(owner, connected.address);
                      if (id !== reading.current) return;
                      visit.peekBalance();
                      await read(false);
                  } catch (e) {
                      if (id === reading.current)
                          setSource({
                              ...current,
                              error:
                                  e?.message === "network"
                                      ? "Switch to Tempo to check this transfer."
                                      : "Transfer still pending.",
                          });
                  } finally {
                      if (id === reading.current) {
                          prompting.current = false;
                          setConnecting(false);
                      }
                  }
              },
          }
        : direct && !connected
        ? {
              label: connecting ? "Connecting…" : "Connect " + name,
              run: () => read(true),
          }
        : direct
        ? {
              label: "Review in " + name,
              run: () =>
                  visit.addEmbeddedFunds({
                      owner,
                      source: connected.address,
                      amount,
                  }),
          }
        : sourceChain
        ? {
              label: "Review on Relay ↗",
              run: () => {
                  if (!href || locked) return;
                  window.open(href, "_blank", "noopener,noreferrer");
                  change({ ...draft, opened: true });
              },
          }
        : { label: "Choose network", run: choose };
    const helper = opened
        ? "Waiting for OUSD on Tempo"
        : pending
        ? undefined
        : direct
        ? connected && connected.chainId !== CHAIN
            ? "Switches to Tempo · OUSD only"
            : "OUSD on Tempo · Network fees apply"
        : sourceChain
        ? "Review fees and minimums on relay.link"
        : "Send USDC · Receive OUSD on Tempo";
    return {
        menu,
        action,
        helper,
        disabled:
            locked ||
            (!opened &&
                !pending &&
                (!validRelayInput(amount) ||
                    (direct ? !name : !!sourceChain && !href))),
        body: (
            <Panel key={owner}>
                {menu ? (
                    <SourceMenu
                        walletName={name}
                        sourceId={sourceId}
                        select={select}
                        back={() => select(draft.sourceId)}
                    />
                ) : (
                    <>
                        {opened ? (
                            <div className="sent">
                                <p role="status">
                                    Complete the transfer in Relay.
                                </p>
                                <button
                                    type="button"
                                    className="link"
                                    disabled={disabled}
                                    onClick={() =>
                                        change({ ...draft, opened: false })
                                    }
                                >
                                    Review route again
                                </button>
                            </div>
                        ) : (
                            !pending && (
                                <FundingAmount
                                    amount={amount}
                                    disabled={locked}
                                    unit={direct ? "OUSD" : "USDC"}
                                    change={(value) =>
                                        change({ ...draft, amount: value })
                                    }
                                />
                            )
                        )}
                        <div className="pair">
                            <button
                                type="button"
                                className="route-row link"
                                aria-label="Choose funding source"
                                aria-haspopup="menu"
                                aria-expanded={false}
                                ref={trigger}
                                onClick={choose}
                                disabled={locked || opened}
                            >
                                <span className="side">From</span>
                                {direct ? (
                                    walletIcon(name)
                                ) : sourceChain ? (
                                    <ChainMark
                                        name={sourceChain.name}
                                        size={28}
                                    />
                                ) : (
                                    <span className="stack">
                                        <ChainMark name="base" />
                                        <ChainMark name="ethereum" />
                                        <ChainMark name="solana" />
                                    </span>
                                )}
                                <span className="route-text">
                                    {direct
                                        ? name
                                        : sourceChain
                                        ? sourceChain.name
                                        : "Choose network"}
                                    <small>
                                        {direct
                                            ? "OUSD" +
                                              (connected
                                                  ? " · " +
                                                    short(connected.address)
                                                  : " on Tempo")
                                            : "USDC via Relay"}
                                    </small>
                                </span>
                                {!opened && <Icon name="chevron" size={16} />}
                            </button>
                            <DepositAddress owner={owner} />
                        </div>
                        {notice && (
                            <p role="status">{current?.error || notice}</p>
                        )}
                        {view.embeddedFunding && !opened && !pending && (
                            <button
                                className="link other"
                                type="button"
                                aria-label="Add funds with Privy"
                                disabled={locked}
                                onClick={() => visit.addEmbeddedFunds()}
                            >
                                <ChainMark name="privy" size={20} />
                                More options with Privy{" "}
                                <Icon name="forward" size={14} />
                            </button>
                        )}
                    </>
                )}
            </Panel>
        ),
    };
}
