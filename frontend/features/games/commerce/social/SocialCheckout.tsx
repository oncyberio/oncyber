import {
    useEffect,
    useRef,
    useState,
    type MutableRefObject,
    type RefObject,
} from "react";
import styled from "styled-components";
import { lobbyTokens as lobby, baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../../interface/gameControls";
import { priceLabel as money } from "../../../../../games/runtime/src/storefront";
import { Panel } from "../checkoutStyles";
import { connectFrame, SocialRoom } from "./bridge";
import { ProductPortrait } from "./ProductPortrait";
import type { Products } from "./catalog";
import type { Site, Operation } from "./client";
import { socialVisit, type View, type Visit } from "./visit";

const Sheet = styled(Panel)`
    .body {
        gap: 18px;
        padding-bottom: 12px;
    }
    .block {
        display: grid;
        gap: 10px;
        overflow-wrap: anywhere;
    }
    .line {
        border-top: 1px solid var(--oc-line);
        padding-top: 16px;
    }
    .block h3 {
        font-size: ${base.font.size.body}px;
    }
    .chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }
    .chip-row button,
    .text-button {
        border: 1px solid var(--oc-line-strong);
        border-radius: var(--oc-radius-control);
        background: transparent;
        color: var(--oc-ink);
        font: inherit;
        padding: 8px 11px;
        min-height: 38px;
        cursor: pointer;
    }
    .chip-row button[aria-pressed="true"] {
        background: var(--oc-ink);
        color: var(--oc-canvas);
    }
    .chip-row button:disabled,
    .text-button:disabled {
        opacity: 0.5;
        cursor: default;
    }
    .chip-row button:hover:enabled,
    .text-button:hover:enabled {
        border-color: var(--oc-ink);
    }
    .identity {
        font: 14px/1.4 var(--oc-mono);
        overflow-wrap: anywhere;
    }
    .big {
        font-size: 38px;
        line-height: 1.15;
        letter-spacing: -0.035em;
    }
    .row {
        gap: 12px;
        overflow-wrap: anywhere;
    }
    .row > :last-child {
        flex-shrink: 0;
    }
    .row > span {
        min-width: 0;
    }
    .address {
        font: 12px/1.6 var(--oc-mono);
        word-break: break-all;
    }
    .opt {
        display: flex;
        align-items: center;
        gap: 10px;
        cursor: pointer;
        min-height: 40px;
    }
    .opt input {
        accent-color: var(--oc-ink);
        width: 18px;
        height: 18px;
        margin: 0;
    }
    .opt:focus-within {
        outline: 2px solid var(--oc-ink);
        outline-offset: 2px;
    }
    .item {
        display: flex;
        gap: 14px;
        align-items: center;
        overflow-wrap: anywhere;
    }
    .item .preview,
    .product .preview {
        flex: none;
        width: 64px;
        height: 72px;
        color: var(--oc-canvas);
    }
    .product {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
    }
    .product .preview {
        width: 38px;
        height: 42px;
    }
    .item h3 {
        font-size: 18px;
    }
    .item div {
        min-width: 0;
    }
    .item .big {
        margin-left: auto;
        flex-shrink: 0;
    }
    .entry {
        border-bottom: 1px solid var(--oc-line);
        padding-bottom: 10px;
    }
    .entry small {
        display: block;
    }
    details > summary {
        cursor: pointer;
        padding: 10px 0;
    }
    .target {
        position: relative;
        aspect-ratio: 1;
        width: 100%;
        background: var(--oc-canvas);
        border: 1px solid var(--oc-line-strong);
        border-radius: var(--oc-radius-inset);
        cursor: crosshair;
    }
    .target i {
        position: absolute;
        transform: translate(-50%, -50%);
        border-radius: 50%;
        background: var(--oc-ink);
        border: 4px double var(--oc-canvas);
        pointer-events: none;
    }
    progress {
        width: 100%;
        accent-color: var(--oc-ink);
    }
`;
const Notice = styled.div`
    position: fixed;
    top: 18px;
    right: 18px;
    max-width: min(380px, 90vw);
    z-index: 15;
    padding: 12px 18px;
    pointer-events: none;
    color: ${lobby.color.ink};
    background: ${lobby.vr.panel};
    border: 1px solid ${base.color.line.default};
    box-shadow: ${lobby.glass.shadow};
    border-radius: 20px;
`;

const labels: Record<Operation["action"], string> = {
    send: "Send",
    tip: "Tip",
    gift: "Buy gift",
    give: "Give item",
    consume: "Use item",
    buy: "Buy",
    collect: "Collect",
    contribute: "Contribute",
    revoke: "Remove allowance",
    revokeAll: "Remove all allowances",
    freeze: "Freeze game wallet",
    receiving: "Receiving",
    sponsor: "Fund prizes",
    daily: "Set daily limit",
    fund: "Add $1 in test credits",
    tempo: "Send test AlphaUSD",
    claim: "Prize",
    state: "Wallet",
};
const peerActions = ["send", "tip", "gift", "give", "tempo"];
const amounts = [2, 5, 10, 25, 50, 100];
function Choices({
    values,
    selected,
    disabled,
    onPick,
}: {
    values: number[];
    selected: number;
    disabled?: boolean;
    onPick(n: number): void;
}) {
    return (
        <div className="chip-row">
            {values.map((n) => (
                <button
                    key={n}
                    type="button"
                    disabled={disabled}
                    aria-pressed={n === selected}
                    onClick={() => onPick(n)}
                >
                    {money(n)}
                </button>
            ))}
        </div>
    );
}
function Sidebar({
    view,
    visit,
    title,
    products,
    site,
    frameSrc,
}: {
    view: View;
    visit: Visit;
    title: string;
    products: Products;
    site: Site;
    frameSrc: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (view.provider) el.show();
        else el.showModal();
        el.focus();
        return () => el.close();
    }, [!!view.provider]);
    const { op, data, quote, busy, player, round } = view;
    const s = data?.state;
    const [amount, setAmount] = useState(10);
    const [daily, setDaily] = useState<number>();
    const [time, setTime] = useState(15);
    useEffect(() => {
        if (round?.op !== "target") return;
        const end = Date.now() + round.remainingMs;
        const tick = () => {
            const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
            setTime(seconds);
            if (seconds === 0 && !busy)
                void visit.challenge({ op: "finish", round: round.round });
        };
        const timer = setInterval(tick, 500);
        tick();
        return () => clearInterval(timer);
    }, [round, busy]);
    function primary() {
        if (!op) return "";
        if (op.action === "freeze")
            return op.enabled ? "Freeze game wallet" : "Unfreeze game wallet";
        if (op.action === "receiving")
            return op.enabled
                ? "Allow incoming gifts and tips"
                : "Stop receiving";
        if (op.action === "buy" && op.limit)
            return (
                "Allow " + money(op.limit) + " and buy for " + money(op.cents)
            );
        return (
            labels[op.action] +
            ("cents" in op && op.cents !== undefined
                ? " " + money(op.cents)
                : "")
        );
    }
    const id = op && "product" in op ? op.product : undefined;
    const product = id && products[id];
    const limits = amounts.filter((n) => n > (product?.cents || 0));
    const granting = op?.action === "buy" && op.limit;
    const temp = op?.action === "tempo";
    const cost = op && "cents" in op ? op.cents : undefined;
    const low =
        s &&
        cost &&
        op.action !== "daily" &&
        !temp &&
        s.balance < (granting || cost);
    const heading = op
        ? "Review"
        : player
        ? "Send or gift"
        : round
        ? "Target challenge"
        : "Game wallet";
    const items = Object.entries(products);
    const portrait = (id: string) => (
        <ProductPortrait
            site={site}
            frameSrc={frameSrc}
            products={products}
            id={id}
        />
    );
    const needsFunds = s && !s.funded && !op && !player && !round;
    const review = visit.review;
    return (
        <Sheet
            ref={ref}
            data-game-overlay="purchase"
            data-guest={view.provider || undefined}
            aria-label={heading}
            onKeyDown={(e) => e.stopPropagation()}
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
                            alt="Oncyber"
                            width={24}
                        />
                        <h2>{heading}</h2>
                    </div>
                    <button
                        type="button"
                        aria-label="Close"
                        disabled={view.submitting}
                        onClick={visit.close}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="body" key={op?.action || heading}>
                    {s && (
                        <>
                            {player && (
                                <section className="block">
                                    <small>Recipient in this room</small>
                                    <strong className="identity">
                                        <bdi>
                                            {view.name || "Checking identity…"}
                                        </bdi>
                                    </strong>
                                    <p>
                                        Match the player code with the one in
                                        their game wallet.
                                    </p>
                                </section>
                            )}
                            {op ? (
                                <section className="block">
                                    {product ? (
                                        <div className="item">
                                            {portrait(id)}
                                            <div>
                                                <h3>
                                                    <bdi>{product.name}</bdi>
                                                </h3>
                                                <small>
                                                    <bdi>{title}</bdi>
                                                </small>
                                            </div>
                                            {cost && (
                                                <span className="big">
                                                    {money(cost)}
                                                </span>
                                            )}
                                        </div>
                                    ) : (
                                        <>
                                            <small>{labels[op.action]}</small>
                                            {cost !== undefined && (
                                                <strong className="big">
                                                    {money(cost)}
                                                </strong>
                                            )}
                                        </>
                                    )}
                                    {op.action === "buy" &&
                                        limits.length > 0 &&
                                        !s.remaining && (
                                            <>
                                                <label className="opt">
                                                    <input
                                                        type="checkbox"
                                                        disabled={busy}
                                                        checked={!!granting}
                                                        onChange={(e) =>
                                                            void review({
                                                                action: "buy",
                                                                product: id,
                                                                cents: cost,
                                                                ...(e
                                                                    .currentTarget
                                                                    .checked
                                                                    ? {
                                                                          limit:
                                                                              limits.find(
                                                                                  (
                                                                                      n
                                                                                  ) =>
                                                                                      n >=
                                                                                      10
                                                                              ) ||
                                                                              limits[0],
                                                                      }
                                                                    : {}),
                                                            })
                                                        }
                                                    />
                                                    Don’t ask again for this
                                                    game
                                                </label>
                                                {granting ? (
                                                    <>
                                                        <Choices
                                                            values={limits}
                                                            selected={granting}
                                                            disabled={busy}
                                                            onPick={(limit) =>
                                                                void review({
                                                                    ...op,
                                                                    limit,
                                                                })
                                                            }
                                                        />
                                                        <p>
                                                            {money(cost)} now.
                                                            Up to{" "}
                                                            {money(
                                                                granting - cost
                                                            )}{" "}
                                                            more for automatic
                                                            purchases in this
                                                            game for 15 minutes.
                                                            Remove anytime in
                                                            Game wallet.
                                                        </p>
                                                    </>
                                                ) : (
                                                    <p>
                                                        One purchase only. We’ll
                                                        ask again next time.
                                                    </p>
                                                )}
                                            </>
                                        )}
                                    {peerActions.includes(op.action) && (
                                        <p>
                                            One time only. Sending to this
                                            player can’t be undone. Your game
                                            allowance won’t be used.
                                        </p>
                                    )}
                                    {op.action === "give" && (
                                        <p>
                                            One copy will leave your inventory.
                                        </p>
                                    )}
                                    {op.action === "consume" && (
                                        <p>
                                            Remove one copy from your inventory
                                            and use it in this game.
                                        </p>
                                    )}
                                    {op.action === "collect" && (
                                        <p>
                                            Saved to your inventory in this
                                            game. No NFT will be minted.
                                        </p>
                                    )}
                                    {op.action === "contribute" && (
                                        <p>
                                            {money(s.goal)} of{" "}
                                            {money(product.goalCents)} raised.
                                            Contributions are final.
                                        </p>
                                    )}
                                    {op.action === "freeze" && op.enabled && (
                                        <p>
                                            Stops purchases and incoming gifts
                                            and removes all test credit
                                            allowances.
                                        </p>
                                    )}
                                    {op.action === "receiving" &&
                                        op.enabled && (
                                            <p>
                                                Players in the same room can
                                                send you gifts or tips. Turn
                                                this off anytime.
                                            </p>
                                        )}
                                    {temp && quote?.destination && (
                                        <>
                                            <small>
                                                Recipient’s Privy game wallet ·
                                                Tempo Moderato
                                            </small>
                                            <p className="address">
                                                {quote.destination}
                                            </p>
                                            <p>
                                                Testnet fees may apply. The
                                                transfer and wallet addresses
                                                will be public on the testnet.
                                            </p>
                                        </>
                                    )}
                                    <div className="row line">
                                        <span>
                                            {temp
                                                ? "AlphaUSD test balance"
                                                : "Test credit balance"}
                                        </span>
                                        <strong>
                                            {money(
                                                temp
                                                    ? view.testBalance || 0
                                                    : s.balance
                                            )}
                                        </strong>
                                    </div>
                                    {!!low && s.funded && (
                                        <p>
                                            Insufficient credits. Close and open
                                            Game wallet to manage your balance.
                                        </p>
                                    )}
                                </section>
                            ) : round ? (
                                <section className="block">
                                    {round.op === "target" ? (
                                        <>
                                            <div className="row">
                                                <span>Hit 4 of 5 targets</span>
                                                <strong>{time}s</strong>
                                            </div>
                                            <button
                                                className="target"
                                                aria-label="Target board"
                                                disabled={busy}
                                                onClick={(e) => {
                                                    const b =
                                                        e.currentTarget.getBoundingClientRect();
                                                    void visit.challenge({
                                                        op: "shoot",
                                                        round: round.round,
                                                        index: round.index,
                                                        x: Math.round(
                                                            ((e.clientX -
                                                                b.left) *
                                                                1000) /
                                                                b.width
                                                        ),
                                                        y: Math.round(
                                                            ((e.clientY -
                                                                b.top) *
                                                                1000) /
                                                                b.height
                                                        ),
                                                    });
                                                }}
                                            >
                                                <i
                                                    style={{
                                                        left:
                                                            round.x / 10 + "%",
                                                        top: round.y / 10 + "%",
                                                        width:
                                                            round.radius / 5 +
                                                            "%",
                                                        height:
                                                            round.radius / 5 +
                                                            "%",
                                                    }}
                                                />
                                            </button>
                                        </>
                                    ) : (
                                        <h3>Round complete</h3>
                                    )}
                                    <p>
                                        {round.score} hits · 10¢ prize · No
                                        entry fee
                                    </p>
                                </section>
                            ) : player ? (
                                <section className="block">
                                    <div className="row">
                                        <h3>Test credits</h3>
                                        <strong>
                                            {money(s.balance)} available
                                        </strong>
                                    </div>
                                    <Choices
                                        selected={amount}
                                        values={amounts}
                                        onPick={setAmount}
                                        disabled={busy}
                                    />
                                    <div className="chip-row">
                                        {(["send", "tip"] as const).map(
                                            (action) => (
                                                <button
                                                    disabled={
                                                        busy ||
                                                        !view.name ||
                                                        s.frozen ||
                                                        s.balance < amount
                                                    }
                                                    key={action}
                                                    onClick={() =>
                                                        void review({
                                                            action,
                                                            cents: amount,
                                                        })
                                                    }
                                                >
                                                    {labels[action]}{" "}
                                                    {money(amount)}
                                                </button>
                                            )
                                        )}
                                    </div>
                                    {data.tempo &&
                                        view.testBalance !== undefined && (
                                            <button
                                                className="text-button"
                                                disabled={
                                                    busy ||
                                                    s.frozen ||
                                                    view.testBalance < amount
                                                }
                                                onClick={() =>
                                                    void review({
                                                        action: "tempo",
                                                        cents: amount,
                                                    })
                                                }
                                            >
                                                Send {money(amount)} in test
                                                AlphaUSD
                                            </button>
                                        )}
                                    {items
                                        .filter(([, p]) => p.giftable)
                                        .map(([product, p]) => (
                                            <div
                                                key={product}
                                                className="block line"
                                            >
                                                <h3 className="product">
                                                    {portrait(product)}
                                                    <bdi>{p.name}</bdi>
                                                </h3>
                                                <div className="chip-row">
                                                    <button
                                                        disabled={
                                                            busy ||
                                                            !view.name ||
                                                            s.frozen
                                                        }
                                                        onClick={() =>
                                                            void review({
                                                                action: "gift",
                                                                product,
                                                                cents: p.cents,
                                                            })
                                                        }
                                                    >
                                                        Buy as gift ·{" "}
                                                        {money(p.cents)}
                                                    </button>
                                                    {!!s.inventory[product] &&
                                                        !p.collectible && (
                                                            <button
                                                                disabled={
                                                                    busy ||
                                                                    !view.name ||
                                                                    s.frozen
                                                                }
                                                                onClick={() =>
                                                                    void review(
                                                                        {
                                                                            action: "give",
                                                                            product,
                                                                        }
                                                                    )
                                                                }
                                                            >
                                                                Give from
                                                                inventory
                                                            </button>
                                                        )}
                                                </div>
                                            </div>
                                        ))}
                                </section>
                            ) : (
                                <>
                                    <section className="block">
                                        <div className="row">
                                            <small>Test credits</small>
                                            <button
                                                aria-label="Refresh"
                                                className="icon"
                                                disabled={busy}
                                                onClick={() =>
                                                    void visit.refresh()
                                                }
                                            >
                                                <Icon name="wallet" size={18} />
                                            </button>
                                        </div>
                                        <strong className="big">
                                            {money(s.balance)}
                                        </strong>
                                        <small>
                                            Player code · {data.playerRef}
                                        </small>
                                        {s.frozen && <h3>Wallet frozen</h3>}
                                        <p>
                                            Choose a player in People to send
                                            credits or a gift.
                                        </p>
                                        <button
                                            className="text-button"
                                            disabled={busy}
                                            onClick={() =>
                                                void review({
                                                    action: "receiving",
                                                    enabled: !s.receiving,
                                                })
                                            }
                                        >
                                            {s.receiving
                                                ? "Stop receiving gifts and tips"
                                                : "Allow gifts and tips"}
                                        </button>
                                    </section>
                                    <section className="block line">
                                        <div className="row">
                                            <h3>
                                                <bdi>{title}</bdi>
                                            </h3>
                                            <small>
                                                {money(s.remaining)} allowed
                                            </small>
                                        </div>
                                        {!!s.remaining && (
                                            <>
                                                <p>
                                                    Automatic purchases end at{" "}
                                                    {new Date(
                                                        s.expiresAt
                                                    ).toLocaleTimeString()}
                                                    .
                                                </p>
                                                <button
                                                    className="text-button"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        void review({
                                                            action: "revoke",
                                                        })
                                                    }
                                                >
                                                    Remove allowance
                                                </button>
                                            </>
                                        )}
                                        {items.map(([product, p]) => (
                                            <div
                                                key={product}
                                                className="block"
                                            >
                                                <div className="row">
                                                    <span className="product">
                                                        {portrait(product)}
                                                        <bdi>{p.name}</bdi>
                                                        {!!s.inventory[
                                                            product
                                                        ] && (
                                                            <small>
                                                                {" "}
                                                                ×{" "}
                                                                {
                                                                    s.inventory[
                                                                        product
                                                                    ]
                                                                }
                                                            </small>
                                                        )}
                                                    </span>
                                                    {(p.collectible ||
                                                        p.goalCents ||
                                                        p.persistent) &&
                                                        !s.inventory[
                                                            product
                                                        ] && (
                                                            <button
                                                                className="text-button"
                                                                disabled={
                                                                    busy ||
                                                                    s.frozen ||
                                                                    s.goal ===
                                                                        p.goalCents
                                                                }
                                                                onClick={() =>
                                                                    void review(
                                                                        {
                                                                            action: p.goalCents
                                                                                ? "contribute"
                                                                                : p.collectible
                                                                                ? "collect"
                                                                                : "buy",
                                                                            product,
                                                                            cents: p.cents,
                                                                        }
                                                                    )
                                                                }
                                                            >
                                                                {p.goalCents
                                                                    ? "Contribute"
                                                                    : p.collectible
                                                                    ? "Collect"
                                                                    : "Buy"}{" "}
                                                                {money(p.cents)}
                                                            </button>
                                                        )}
                                                </div>
                                                {!!p.goalCents && (
                                                    <>
                                                        <progress
                                                            max={p.goalCents}
                                                            value={s.goal}
                                                        />
                                                        <small>
                                                            {money(s.goal)} of{" "}
                                                            {money(p.goalCents)}{" "}
                                                            raised
                                                        </small>
                                                    </>
                                                )}
                                            </div>
                                        ))}
                                    </section>
                                    {data.tempo && (
                                        <section className="block line">
                                            <h3>Privy game wallet</h3>
                                            <p>
                                                Link for 24 hours to send test
                                                AlphaUSD on Moderato. Your
                                                wallet address is visible to the
                                                sender.
                                            </p>
                                            <button
                                                className="text-button"
                                                disabled={busy}
                                                onClick={() =>
                                                    void visit.link()
                                                }
                                            >
                                                {view.testBalance !== undefined
                                                    ? "Refresh · " +
                                                      money(view.testBalance)
                                                    : "Link Privy game wallet"}
                                            </button>
                                        </section>
                                    )}
                                    {data.challenge && (
                                        <section className="block line">
                                            <h3>
                                                Target challenge ·{" "}
                                                {money(s.pool)} in prizes
                                            </h3>
                                            <p>
                                                Hit 4 of 5 in 15 seconds for
                                                10¢. Free entry. One prize per
                                                day.
                                            </p>
                                            <button
                                                className="text-button"
                                                disabled={busy || s.pool < 10}
                                                onClick={() =>
                                                    void visit.challenge({
                                                        op: "start",
                                                    })
                                                }
                                            >
                                                Start challenge
                                            </button>
                                            {data.canSponsor && (
                                                <button
                                                    className="text-button"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        void review({
                                                            action: "sponsor",
                                                            cents: 50,
                                                        })
                                                    }
                                                >
                                                    Sponsor 50¢ of prizes
                                                </button>
                                            )}
                                        </section>
                                    )}
                                    <details className="line">
                                        <summary>Limits and privacy</summary>
                                        <section className="block">
                                            <p>
                                                {money(s.spent)} spent of{" "}
                                                {money(s.daily)} daily. Resets
                                                at midnight UTC.
                                            </p>
                                            <Choices
                                                values={[0, 10, 25, 50, 100]}
                                                selected={daily ?? s.daily}
                                                disabled={busy}
                                                onPick={setDaily}
                                            />
                                            {daily !== undefined &&
                                                daily !== s.daily && (
                                                    <button
                                                        className="text-button"
                                                        disabled={busy}
                                                        onClick={() =>
                                                            void review({
                                                                action: "daily",
                                                                cents: daily,
                                                            })
                                                        }
                                                    >
                                                        Review daily limit
                                                    </button>
                                                )}
                                            <button
                                                className="text-button"
                                                disabled={busy}
                                                onClick={() =>
                                                    void review({
                                                        action: "revokeAll",
                                                    })
                                                }
                                            >
                                                Remove all game allowances
                                            </button>
                                            <button
                                                className="text-button"
                                                disabled={busy}
                                                onClick={() =>
                                                    void review({
                                                        action: "freeze",
                                                        enabled: !s.frozen,
                                                    })
                                                }
                                            >
                                                {s.frozen
                                                    ? "Unfreeze"
                                                    : "Freeze"}{" "}
                                                game wallet
                                            </button>
                                        </section>
                                    </details>
                                    <section className="block line">
                                        <h3>Activity</h3>
                                        {!s.history.length && (
                                            <small>No activity yet</small>
                                        )}
                                        {s.history.map((r) => (
                                            <div
                                                className="row entry"
                                                key={r.id}
                                            >
                                                <span>
                                                    {r.direction === "in" &&
                                                    r.action !== "fund"
                                                        ? "Received"
                                                        : labels[r.action]}{" "}
                                                    {r.product || ""}
                                                    <small>
                                                        {r.game} ·{" "}
                                                        {new Date(
                                                            r.at
                                                        ).toLocaleDateString()}
                                                    </small>
                                                </span>
                                                {!!r.cents && (
                                                    <strong>
                                                        {r.direction === "out"
                                                            ? "−"
                                                            : r.direction ===
                                                              "in"
                                                            ? "+"
                                                            : ""}
                                                        {money(r.cents)}
                                                    </strong>
                                                )}
                                            </div>
                                        ))}
                                    </section>
                                </>
                            )}
                        </>
                    )}
                </div>
                <footer>
                    {view.error && <p role="alert">{view.error}</p>}
                    {busy && (
                        <p role="status">
                            {view.submitting ? "Confirming…" : "Checking…"}
                        </p>
                    )}
                    {op && low && !s.funded && (
                        <ActionButton
                            $variant="white"
                            disabled={busy}
                            onClick={() => void visit.fund()}
                        >
                            Get $1 in test credits
                        </ActionButton>
                    )}
                    {op && quote && (!low || s.funded) && (
                        <ActionButton
                            $variant="white"
                            disabled={busy || !!low}
                            onClick={visit.confirm}
                        >
                            {primary()}
                        </ActionButton>
                    )}
                    {op && !quote && !busy && (
                        <ActionButton
                            $variant="white"
                            onClick={() => void review(op)}
                        >
                            Review again
                        </ActionButton>
                    )}
                    {needsFunds && (
                        <ActionButton
                            $variant="white"
                            disabled={busy}
                            onClick={() => void review({ action: "fund" })}
                        >
                            Get $1 in test credits
                        </ActionButton>
                    )}
                    <small>
                        {temp ? "Tempo testnet" : "Oncyber sandbox"} · No real
                        money
                    </small>
                </footer>
            </aside>
        </Sheet>
    );
}

export function SocialCheckout({
    site,
    frameSrc,
    frame,
    account,
    products,
    room,
    controls,
    title,
    onBusyChange,
}: {
    site: Site;
    frameSrc: string;
    frame: RefObject<HTMLIFrameElement>;
    account: string;
    products: Products;
    room: SocialRoom;
    controls: MutableRefObject<Visit | null>;
    title: string;
    onBusyChange: (busy: boolean) => void;
}) {
    const [view, setView] = useState<View>({ open: false });
    useEffect(() => {
        const visit = socialVisit(site, products, account, room, setView);
        const game = frame.current;
        controls.current = visit;
        const cleanup = connectFrame(
            game,
            products,
            visit.suggest,
            visit.cancel,
            visit.reset
        );
        return () => {
            controls.current = null;
            visit.dispose();
            cleanup();
        };
    }, [
        site.game,
        site.release,
        site.branch,
        account,
        room,
        products,
        frame,
        controls,
    ]);
    useEffect(() => {
        if (!view.open) return;
        document.exitPointerLock?.();
        onBusyChange(true);
        return () => {
            onBusyChange(false);
            frame.current?.focus();
        };
    }, [view.open, frame, onBusyChange]);
    return (
        <>
            {view.open && controls.current && (
                <Sidebar
                    title={title}
                    site={site}
                    frameSrc={frameSrc}
                    products={products}
                    view={view}
                    visit={controls.current}
                />
            )}
            {view.toast && <Notice role="status">{view.toast}</Notice>}
        </>
    );
}
