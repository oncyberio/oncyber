import { useEffect, useRef } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { ChainMark } from "./ChainMark";
import { relaySources, validRelayInput } from "./relayFunding";
import { CHAIN, hash } from "./terms";
import type { MainnetVisit, State } from "./visit";
import {
    NATIVE,
    STABLE,
    fundingAsset,
    solanaId,
    type FundingKind,
} from "./fundingAssets";
import { fundingUnits, fundingLink, nativeAmount } from "./fundingOptions";
import { balanceText } from "./display";
import {
    useFundingSource,
    useFundingOptions,
    type FundingProfile,
    type WalletPick,
} from "./useFundingSource";
import { Panel } from "./fundingStyle";
import { FundingSources, WalletIcon, availableText } from "./FundingSources";
import { ReceiveCode } from "./ReceiveCode";

// No order, game callback, or allowance crosses a funding boundary.
export type FundingRoute = {
    owner: string;
    sourceId?: number;
    kind?: FundingKind;
    wallet?: WalletPick;
    amount: string;
    opened?: boolean;
    picking?: boolean;
    receiving?: boolean;
};

const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);
function FundingAmount({
    amount,
    change,
    disabled,
}: {
    amount: string;
    change(value: string): void;
    disabled: boolean;
}) {
    const valid = validRelayInput(amount);
    return (
        <div className="money">
            <label className="value">
                <span>$</span>
                <input
                    aria-label="Amount in dollars"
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
            <div className="choices" role="group" aria-label="Preset amounts">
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
    change: (route?: FundingRoute) => void,
    view: Pick<
        State,
        "account" | "embedded" | "walletFunding" | "embeddedFunding"
    >,
    visit: Pick<MainnetVisit, "refresh" | "peekBalance" | "addEmbeddedFunds">,
    disabled: boolean,
    profile?: FundingProfile
) {
    const owner = draft?.owner;
    const { current, discovering, connect, check, prompting } =
        useFundingSource(
            draft,
            view.account,
            profile,
            !!view.walletFunding,
            disabled
        );
    const { options, checking, balances, retry } = useFundingOptions(
        current,
        draft
    );
    const advanced = useRef<HTMLDetailsElement>(null);
    const receive = useRef<HTMLButtonElement>(null);
    const previousMenu = useRef<"pick" | "receive">();
    const menu = !!(draft?.picking || draft?.receiving);
    const changeButton = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (previousMenu.current && !menu) {
            const details = advanced.current;
            if (previousMenu.current === "receive" && details) {
                details.open = true;
                receive.current?.focus();
            } else if (changeButton.current) {
                changeButton.current.focus({ preventScroll: true });
            } else {
                details
                    ?.querySelector("summary")
                    ?.focus({ preventScroll: true });
            }
        }
        previousMenu.current = draft?.receiving
            ? "receive"
            : draft?.picking
            ? "pick"
            : undefined;
    }, [draft?.receiving, draft?.picking, menu]);
    if (!draft) return;
    const { amount, opened } = draft;
    const locked = disabled || prompting;
    const connected = current?.wallet;
    const sender = connected ?? current?.solana;
    const pending = current?.pending;
    const name = connected?.name ?? current?.name;
    const automatic = draft.sourceId == null;
    const selected = automatic
        ? options.find((o) => !o.blocked)
        : options.find(
              (o) =>
                  o.id === draft.sourceId && o.kind === (draft.kind ?? STABLE)
          );
    // A missing price never turns a native token selection into a stablecoin.
    const sourceId = pending
        ? CHAIN
        : draft.sourceId ??
          selected?.id ??
          (name ? CHAIN : current?.solana ? solanaId : undefined);
    const direct = sourceId === CHAIN;
    const kind = draft.kind ?? selected?.kind ?? STABLE;
    const asset = fundingAsset(sourceId, kind);
    const quote = selected?.quote;
    const blocked = options.some(
        (o) => o.id === sourceId && o.kind === kind && o.blocked
    );
    const sourceChain = relaySources.find((row) => row.id === sourceId);
    const matching = sourceId === solanaId ? current?.solana : connected;
    const units = fundingUnits(amount);
    const stable = balances?.[sourceId]?.stable;
    const available =
        selected?.available ?? (kind === STABLE ? stable : undefined);
    const low =
        blocked ||
        (units && available != null && available < units && !selected);
    const noSuggestion = automatic && !selected && !!current?.solana && !!units;
    const loading = !opened && (discovering || checking);
    const smart = !!(sender || current?.ambiguous);
    const chooseSource =
        !loading &&
        !pending &&
        !opened &&
        ((automatic && (current?.ambiguous || !!low || noSuggestion)) ||
            (direct && !name));
    const assisted =
        !direct &&
        !sourceChain &&
        view.embeddedFunding &&
        !smart &&
        !discovering;
    const selectNetwork = !direct && !sourceChain && !assisted;
    const methods = () => {
        if (draft.picking) change({ ...draft, picking: false });
        return visit.addEmbeddedFunds();
    };
    const select = (id?: number, kind?: FundingKind) =>
        change({ ...draft, sourceId: id, kind, picking: false });
    const choose = () => change({ ...draft, picking: true });
    const editWallet = (wallet: WalletPick) =>
        change({
            ...draft,
            wallet,
            sourceId: undefined,
            kind: undefined,
            picking: false,
        });
    const href = fundingLink(owner, sourceId, kind, amount, selected);
    const needsPrice = kind === NATIVE && !href;
    const notice = pending
        ? current?.error || "Check the previous transfer in your wallet."
        : current?.error ||
          (!loading &&
              !opened &&
              (chooseSource && current?.ambiguous
                  ? "Choose a connected wallet to continue."
                  : blocked && available >= units
                  ? "Leave enough for the network fee or change source."
                  : low
                  ? "Choose a smaller amount or another source."
                  : noSuggestion
                  ? "No estimate available. Choose a funding source."
                  : needsPrice
                  ? "Refresh the estimate or choose another source."
                  : undefined));
    const sourceName =
        sender && (direct || matching)
            ? sender.name
            : direct
            ? name
            : sourceChain?.name;
    const hasChange =
        !opened &&
        !pending &&
        !chooseSource &&
        !assisted &&
        (smart || view.embeddedFunding);
    const displayed =
        balances &&
        Object.fromEntries(
            Object.entries(balances)
                .filter(([, v]) => v.stable != null)
                .map(([key, v]) => [key, v.stable])
        );
    const action = opened
        ? { label: "Check balance", run: visit.refresh }
        : pending
        ? {
              label: hash(pending) ? "Check transfer" : "I checked my wallet",
              run: async () => {
                  await check();
                  visit.peekBalance();
              },
          }
        : loading
        ? { label: "Checking options…", run: () => {} }
        : chooseSource
        ? { label: "Choose source", run: choose }
        : needsPrice
        ? { label: "Refresh estimate", run: retry }
        : direct && !connected
        ? {
              label: prompting ? "Connecting…" : "Connect " + name,
              run: connect,
          }
        : direct
        ? {
              label: "Review in " + name,
              run: () => {
                  if (low || locked || !units) return;
                  return visit.addEmbeddedFunds({
                      owner,
                      source: connected.address,
                      amount,
                  });
              },
          }
        : sourceChain
        ? {
              label: "Review transfer ↗",
              run: () => {
                  if (locked || !href || low) return;
                  const fresh = fundingLink(
                      owner,
                      sourceId,
                      kind,
                      amount,
                      selected
                  );
                  if (!fresh || (quote && quote.expires * 1000 <= Date.now()))
                      return retry();
                  window.open(fresh, "_blank", "noopener,noreferrer");
                  change({ ...draft, sourceId, kind, opened: true });
              },
          }
        : assisted
        ? { label: "Choose payment method", run: methods }
        : { label: "Choose network", run: choose };
    const helper = opened
        ? "Waiting for your balance to update"
        : pending || assisted || loading || chooseSource || needsPrice
        ? undefined
        : direct
        ? connected && connected.chainId !== CHAIN
            ? "Your wallet will ask to switch networks"
            : "Network fees may apply"
        : quote
        ? "Est. $" +
          balanceText(selected.output) +
          " received · Check sender in new tab"
        : sourceChain
        ? "Review fees in a new tab"
        : undefined;
    return {
        menu,
        action,
        helper,
        actionKey: smart
            ? [
                  sourceId,
                  kind,
                  matching?.address,
                  connected?.providerId,
                  amount,
                  quote?.input,
                  action.label,
              ].join("/")
            : undefined,
        disabled:
            locked ||
            loading ||
            (!opened &&
                !pending &&
                !chooseSource &&
                !assisted &&
                !selectNetwork &&
                (!validRelayInput(amount) ||
                    !!low ||
                    (direct ? !name : !href && !needsPrice))),
        body: (
            <Panel key={owner}>
                {draft.receiving ? (
                    <ReceiveCode owner={owner} />
                ) : menu ? (
                    <FundingSources
                        amount={amount}
                        walletName={name}
                        sourceId={sourceId}
                        balances={displayed}
                        kind={kind}
                        options={options}
                        wallets={current?.choices
                            .filter(
                                (w) =>
                                    w.providerId !== connected?.providerId ||
                                    w.address !== connected?.address
                            )
                            .filter(
                                (w) => w.address !== current?.solana?.address
                            )}
                        onWallet={editWallet}
                        onAuto={
                            draft.wallet ||
                            (!automatic && smart && !current.ambiguous)
                                ? () =>
                                      change({
                                          ...draft,
                                          wallet: undefined,
                                          sourceId: undefined,
                                          kind: undefined,
                                          picking: false,
                                      })
                                : undefined
                        }
                        methods={
                            smart && view.embeddedFunding ? methods : undefined
                        }
                        select={select}
                        back={() =>
                            !view.embedded && draft.sourceId == null
                                ? change(undefined)
                                : change({ ...draft, picking: false })
                        }
                    />
                ) : (
                    <>
                        {opened ? (
                            <div className="sent">
                                <p role="status">Finish in the new tab.</p>
                                <button
                                    type="button"
                                    className="link"
                                    disabled={disabled}
                                    onClick={() =>
                                        change({ ...draft, opened: false })
                                    }
                                >
                                    Edit transfer
                                </button>
                            </div>
                        ) : (
                            !pending &&
                            !assisted && (
                                <FundingAmount
                                    amount={amount}
                                    disabled={locked}
                                    change={(value) =>
                                        change({ ...draft, amount: value })
                                    }
                                />
                            )
                        )}
                        <div className="route-row funding-source">
                            <span className="side">From</span>
                            {(matching || direct) && sourceName ? (
                                <WalletIcon name={sourceName} />
                            ) : sourceChain ? (
                                <ChainMark name={sourceChain.name} size={28} />
                            ) : (
                                <Icon name="wallet" size={28} />
                            )}
                            <span className="route-text">
                                {sourceName ??
                                    (discovering
                                        ? "Checking wallets…"
                                        : assisted
                                        ? "Card or wallet"
                                        : current?.ambiguous
                                        ? "Connected wallets"
                                        : "Another network")}
                                {asset && matching && " · " + asset.symbol}
                                {asset && matching ? (
                                    <small>
                                        {asset.name}
                                        {available != null && (
                                            <>
                                                {" · " +
                                                    availableText(available)}
                                                <span className="availability-label">
                                                    {" available"}
                                                </span>
                                            </>
                                        )}
                                    </small>
                                ) : (
                                    available != null && (
                                        <small>
                                            {availableText(available)} available
                                        </small>
                                    )
                                )}
                            </span>
                            {hasChange && (
                                <button
                                    ref={changeButton}
                                    type="button"
                                    className="link method"
                                    aria-label="Change payment method"
                                    aria-haspopup={smart ? "menu" : "dialog"}
                                    disabled={locked || discovering}
                                    onClick={smart ? choose : methods}
                                >
                                    Change
                                </button>
                            )}
                        </div>
                        {notice && (
                            <p role="status">{current?.error || notice}</p>
                        )}
                        <details
                            className="funding-details"
                            ref={advanced}
                            onToggle={({ currentTarget }) => {
                                if (currentTarget.open)
                                    currentTarget.scrollIntoView?.({
                                        block: "nearest",
                                    });
                            }}
                        >
                            <summary>
                                Advanced <Icon name="chevron" size={16} />
                            </summary>
                            <div className="route-info">
                                {sourceChain && (
                                    <p>
                                        Sending{" "}
                                        <span>
                                            {kind === NATIVE &&
                                                quote &&
                                                nativeAmount(
                                                    quote.input,
                                                    asset.decimals
                                                ) + " "}
                                            {asset.symbol} on {sourceChain.name}
                                        </span>
                                    </p>
                                )}
                                {matching && (
                                    <p>
                                        From{" "}
                                        <bdi>{short(matching.address)}</bdi>
                                    </p>
                                )}
                                {quote && (
                                    <p>
                                        Est. cost incl. fees{" "}
                                        <span>
                                            $
                                            {balanceText(
                                                BigInt(quote.inputUsd) +
                                                    BigInt(quote.gasUsd)
                                            )}
                                        </span>
                                    </p>
                                )}
                                <p>
                                    Receiving <span>OUSD on Tempo</span>
                                </p>
                                <p>
                                    Destination <bdi>{short(owner)}</bdi>
                                </p>
                                {!opened && !pending && (
                                    <>
                                        {!chooseSource &&
                                            !selectNetwork &&
                                            !smart && (
                                                <button
                                                    className="link"
                                                    type="button"
                                                    aria-label="Choose funding source"
                                                    aria-haspopup="menu"
                                                    disabled={locked}
                                                    onClick={choose}
                                                >
                                                    <Icon
                                                        name="globe"
                                                        size={17}
                                                    />
                                                    {sourceChain
                                                        ? "Change network"
                                                        : "From another network"}
                                                    <Icon
                                                        name="forward"
                                                        size={15}
                                                    />
                                                </button>
                                            )}
                                        <button
                                            ref={receive}
                                            type="button"
                                            className="link"
                                            disabled={locked}
                                            onClick={() =>
                                                change({
                                                    ...draft,
                                                    receiving: true,
                                                })
                                            }
                                        >
                                            <Icon name="scan" size={17} />
                                            Receive by address
                                            <Icon name="forward" size={15} />
                                        </button>
                                    </>
                                )}
                            </div>
                        </details>
                    </>
                )}
            </Panel>
        ),
    };
}
