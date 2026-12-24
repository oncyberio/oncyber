import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base } from "@styles/tokens";
import { ActionButton } from "../interface/gameControls";
import { TradeSheet } from "./tradeStyles";
import {
    fetchBook,
    fetchMarket,
    type Book,
    type Market,
    type Outcome,
    type Side,
} from "./market";
import {
    quoteBuy,
    quoteSell,
    slipped,
    SMALLEST,
    type Quote,
    type QuoteProblem,
} from "./quote";
import { held, load, save, settle, trade, type Practice } from "./practice";
import { fetchRegion, type Region } from "./region";
import type { TradeRequest } from "./host";

const BOOK_MS = 4000;
/** A price older than this is not one to press a button on. */
const STALE_MS = 15000;
const DOLLARS = [5, 10, 25, 100];
const PARTS = [0.25, 0.5, 1];

const money = (n: number) =>
    n.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    });
const cents = (price: number, tick = 0.01) =>
    (price * 100).toLocaleString("en-US", {
        maximumFractionDigits: tick < 0.01 ? 1 : 0,
    }) + "¢";
const count = (n: number) =>
    n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** "Paul wins" for a match, "the answer is Yes" for a question. */
const winning = (name: string) =>
    /^(yes|no)$/i.test(name) ? `the answer is ${name}` : `${name} wins`;

/** What the button would do, or why it can't. */
function reading(
    market: Market,
    book: Book,
    side: Side,
    amount: number,
    own: number,
    cash: number
): Quote | string {
    if (!market.open) return "This market is not taking orders";
    if (!amount) return "Enter an amount";
    if (side === "sell" && amount > own + 1e-6)
        return `You hold ${count(own)} shares`;
    const quote =
        side === "buy"
            ? quoteBuy(market, book, amount)
            : quoteSell(market, book, amount);
    if (typeof quote === "string") {
        const reasons: Record<QuoteProblem, string> = {
            empty: "Nobody is on the other side right now",
            thin: "Not enough offered for that much",
            small: `The smallest order is ${money(SMALLEST)}`,
        };
        return reasons[quote];
    }
    if (side === "buy" && quote.total > cash)
        return `Your practice balance is ${money(cash)}`;
    return quote;
}

export function TradePanel({
    ask,
    onPlaced,
    onClose,
}: {
    ask: TradeRequest;
    onPlaced: (dollars: number) => void;
    onClose: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const alive = useRef<AbortController>();
    const [market, setMarket] = useState<Market>();
    const [books, setBooks] = useState<{ at: number; pair: [Book, Book] }>();
    const [failed, setFailed] = useState(false);
    const [round, setRound] = useState(0);
    const [region, setRegion] = useState<Region>();
    const [practice, setPractice] = useState<Practice>(load);
    const [outcome, setOutcome] = useState<Outcome>(ask.outcome);
    const [side, setSide] = useState<Side>("buy");
    const [typed, setTyped] = useState("10");
    const [placing, setPlacing] = useState(false);
    const [note, setNote] = useState("");
    const [done, setDone] = useState<Quote & { name: string }>();
    const [closing, setClosing] = useState(false);

    const close = useRef<() => void>();
    close.current = () => {
        if (closing) return;
        setClosing(true);
        setTimeout(onClose, base.motion.standard);
    };

    useEffect(() => {
        const box = dialog.current;
        if (box && !box.open) box.showModal();
        const hide = () => close.current?.();
        window.addEventListener("pagehide", hide);
        return () => window.removeEventListener("pagehide", hide);
    }, []);

    // The market and where the visitor is, read once by this page.
    useEffect(() => {
        const task = (alive.current = new AbortController());
        const { signal } = task;
        setFailed(false);
        fetchMarket(ask.market, signal).then(setMarket, () => {
            if (!signal.aborted) setFailed(true);
        });
        void fetchRegion(signal).then((r) => !signal.aborted && setRegion(r));
        // Pay out whatever was decided since the last visit.
        const ids = [...new Set(load().positions.map((p) => p.market))];
        void Promise.all(
            ids
                .slice(0, 20)
                .map((id) => fetchMarket(id, signal).catch(() => null))
        ).then((list) => {
            if (signal.aborted) return;
            const before = load();
            const after = settle(before, list.filter(Boolean));
            if (after === before) return;
            save(after);
            setPractice(after);
        });
        return () => task.abort();
    }, [ask.market, round]);

    // Both order books, for as long as the panel is up.
    useEffect(() => {
        if (!market?.open) return;
        const task = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        const read = async () => {
            try {
                const pair = await Promise.all([
                    fetchBook(market.tokens[0], task.signal),
                    fetchBook(market.tokens[1], task.signal),
                ]);
                if (!task.signal.aborted) setBooks({ at: Date.now(), pair });
            } catch {
                if (task.signal.aborted) return;
                // One missed read leaves the last price; a run of them doesn't.
                setBooks((b) =>
                    b && Date.now() - b.at < STALE_MS ? b : undefined
                );
            }
            if (!task.signal.aborted) timer = setTimeout(read, BOOK_MS);
        };
        void read();
        return () => {
            task.abort();
            clearTimeout(timer);
        };
    }, [market]);

    const own = market ? held(practice, market.id, outcome) : undefined;
    const amount = Number(typed) || 0;
    const book = books?.pair[outcome];
    const now = useMemo(
        () =>
            market && (book || !market.open)
                ? reading(
                      market,
                      book ?? { bids: [], asks: [] },
                      side,
                      amount,
                      own?.shares ?? 0,
                      practice.cash
                  )
                : undefined,
        [market, book, side, amount, own?.shares, practice.cash]
    );
    const quote = typeof now === "object" ? now : undefined;
    const name = market?.outcomes[outcome] ?? "";

    const change = (next: () => void) => {
        setNote("");
        next();
    };
    const pick = (next: Outcome) =>
        change(() => {
            setOutcome(next);
            if (side === "sell") {
                const shares = held(practice, market.id, next)?.shares;
                if (shares) setTyped(String(shares));
                else {
                    setSide("buy");
                    setTyped("10");
                }
            }
        });
    const turn = (next: Side) =>
        change(() => {
            setSide(next);
            setTyped(next === "sell" ? String(own?.shares ?? 0) : "10");
        });

    async function place() {
        if (!market || !quote || placing) return;
        const { signal } = alive.current;
        setPlacing(true);
        setNote("");
        try {
            // Read again at the moment of the order, as an exchange would.
            const pair: [Book, Book] = [...books.pair];
            pair[outcome] = await fetchBook(market.tokens[outcome], signal);
            if (signal.aborted) return;
            setBooks({ at: Date.now(), pair });
            const latest = load();
            const fill = reading(
                market,
                pair[outcome],
                side,
                amount,
                held(latest, market.id, outcome)?.shares ?? 0,
                latest.cash
            );
            if (typeof fill === "string") return;
            if (slipped(quote, fill)) {
                setNote("The price moved. Check it and try again.");
                return;
            }
            const after = trade(latest, market, outcome, fill);
            if (!after) return;
            save(after);
            setPractice(after);
            setDone({ ...fill, name });
            onPlaced(fill.total);
        } catch {
            if (!signal.aborted)
                setNote("Polymarket didn’t answer. Nothing was placed.");
        } finally {
            if (!signal.aborted) setPlacing(false);
        }
    }

    const where =
        region?.state === "closed"
            ? `Practice money: nothing is sent to Polymarket, which takes no new orders where you are (${region.country}).`
            : "Practice money: nothing is sent to Polymarket.";

    return (
        <TradeSheet
            ref={dialog}
            data-game-overlay="purchase"
            data-closing={closing || undefined}
            aria-labelledby="trade-question"
            onCancel={(event) => {
                event.preventDefault();
                close.current();
            }}
            onClick={(event) =>
                event.target === event.currentTarget && close.current()
            }
        >
            <aside>
                <header>
                    <button
                        type="button"
                        aria-label="Close"
                        onClick={() => close.current()}
                    >
                        <Icon name="close" size={18} />
                    </button>
                </header>
                <div className="scroll">
                    {done ? (
                        <Placed
                            trade={done}
                            market={market}
                            practice={practice}
                        />
                    ) : (
                        <form
                            className="content"
                            id="trade"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void place();
                            }}
                        >
                            <div className="question">
                                <small>
                                    Practice balance {money(practice.cash)}
                                </small>
                                <h2 id="trade-question">
                                    {market?.question ??
                                        (failed
                                            ? "This market didn’t load"
                                            : "Loading the market…")}
                                </h2>
                                {market?.slug && (
                                    <a
                                        href={`https://polymarket.com/market/${market.slug}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        Rules on Polymarket
                                    </a>
                                )}
                            </div>
                            {market && (
                                <>
                                    <div
                                        className="answers"
                                        role="group"
                                        aria-label="Answer"
                                    >
                                        {market.outcomes.map((label, i) => {
                                            const b = books?.pair[i];
                                            const best = (
                                                side === "buy"
                                                    ? b?.asks
                                                    : b?.bids
                                            )?.[0]?.price;
                                            return (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    aria-pressed={outcome === i}
                                                    onClick={() =>
                                                        pick(i as Outcome)
                                                    }
                                                >
                                                    <span>{label}</span>
                                                    <strong>
                                                        {cents(
                                                            best ??
                                                                market.prices[
                                                                    i
                                                                ],
                                                            market.tick
                                                        )}
                                                    </strong>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {own && (
                                        <div
                                            className="sides"
                                            role="group"
                                            aria-label="Order"
                                        >
                                            {(["buy", "sell"] as const).map(
                                                (s) => (
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        aria-pressed={
                                                            side === s
                                                        }
                                                        onClick={() => turn(s)}
                                                    >
                                                        {s === "buy"
                                                            ? "Buy"
                                                            : "Sell"}
                                                    </button>
                                                )
                                            )}
                                        </div>
                                    )}
                                    <label className="entry">
                                        {side === "buy" && <span>$</span>}
                                        <input
                                            autoFocus
                                            inputMode="decimal"
                                            autoComplete="off"
                                            aria-label={
                                                side === "buy"
                                                    ? "Dollars to spend"
                                                    : "Shares to sell"
                                            }
                                            style={{
                                                width: `${
                                                    Math.max(1, typed.length) +
                                                    0.4
                                                }ch`,
                                            }}
                                            value={typed}
                                            onFocus={(e) =>
                                                e.currentTarget.select()
                                            }
                                            onChange={(e) => {
                                                const text = e.target.value
                                                    .replace(",", ".")
                                                    .trim();
                                                if (
                                                    /^\d{0,6}(\.\d{0,2})?$/.test(
                                                        text
                                                    )
                                                )
                                                    change(() =>
                                                        setTyped(text)
                                                    );
                                            }}
                                        />
                                        {side === "sell" && <span>shares</span>}
                                    </label>
                                    <div className="shortcuts">
                                        {side === "buy"
                                            ? DOLLARS.map((d) => (
                                                  <button
                                                      key={d}
                                                      type="button"
                                                      className="link"
                                                      aria-pressed={
                                                          amount === d
                                                      }
                                                      onClick={() =>
                                                          change(() =>
                                                              setTyped(
                                                                  String(d)
                                                              )
                                                          )
                                                      }
                                                  >
                                                      ${d}
                                                  </button>
                                              ))
                                            : PARTS.map((part) => {
                                                  const n =
                                                      Math.floor(
                                                          own.shares *
                                                              part *
                                                              100
                                                      ) / 100;
                                                  return (
                                                      <button
                                                          key={part}
                                                          type="button"
                                                          className="link"
                                                          aria-pressed={
                                                              amount === n
                                                          }
                                                          onClick={() =>
                                                              change(() =>
                                                                  setTyped(
                                                                      String(n)
                                                                  )
                                                              )
                                                          }
                                                      >
                                                          {part === 1
                                                              ? "All"
                                                              : `${
                                                                    part * 100
                                                                }%`}
                                                      </button>
                                                  );
                                              })}
                                    </div>
                                    <Terms
                                        quote={quote}
                                        side={side}
                                        name={name}
                                        tick={market.tick}
                                    />
                                    <Holdings
                                        practice={practice}
                                        market={market}
                                    />
                                </>
                            )}
                        </form>
                    )}
                </div>
                <footer>
                    <p role="status">{note}</p>
                    <div className="actions">
                        {done ? (
                            <ActionButton
                                $variant="white"
                                $shape="pill"
                                autoFocus
                                onClick={() => close.current()}
                            >
                                Back to the plaza
                            </ActionButton>
                        ) : failed ? (
                            <ActionButton
                                $variant="white"
                                $shape="pill"
                                onClick={() => setRound(round + 1)}
                            >
                                Try again
                            </ActionButton>
                        ) : (
                            <ActionButton
                                type="submit"
                                form="trade"
                                $variant="white"
                                $shape="pill"
                                data-pending={placing || undefined}
                                disabled={!quote || placing}
                            >
                                {placing
                                    ? "Placing…"
                                    : quote
                                    ? side === "buy"
                                        ? `Buy ${name} for ${money(amount)}`
                                        : `Sell for ${money(quote.total)}`
                                    : typeof now === "string"
                                    ? now
                                    : "Reading prices…"}
                            </ActionButton>
                        )}
                    </div>
                    <small className="where">{where}</small>
                </footer>
            </aside>
        </TradeSheet>
    );
}

function Terms({
    quote,
    side,
    name,
    tick,
}: {
    quote?: Quote;
    side: Side;
    name: string;
    tick: number;
}) {
    const rows: [string, string][] =
        side === "buy"
            ? [
                  [
                      "Average price",
                      quote ? cents(quote.price, tick / 10) : "–",
                  ],
                  ["Shares", quote ? count(quote.shares) : "–"],
                  ["Polymarket fee", quote ? money(quote.fee) : "–"],
                  [
                      `Pays if ${winning(name)}`,
                      quote ? money(quote.shares) : "–",
                  ],
              ]
            : [
                  [
                      "Average price",
                      quote ? cents(quote.price, tick / 10) : "–",
                  ],
                  ["Polymarket fee", quote ? money(quote.fee) : "–"],
                  ["You get", quote ? money(quote.total) : "–"],
              ];
    return (
        <div className="breakdown">
            {rows.map(([label, value], i) => (
                <p key={label} data-main={i === rows.length - 1 || undefined}>
                    <span>{label}</span>
                    <bdi>{value}</bdi>
                </p>
            ))}
        </div>
    );
}

function Holdings({
    practice,
    market,
}: {
    practice: Practice;
    market: Market;
}) {
    const list = practice.positions;
    if (!list.length) return null;
    return (
        <details>
            <summary className="balance-line">
                <span>What you hold</span>
                <bdi>{list.length}</bdi>
                <span className="suffix">
                    <Icon name="chevron" size={16} />
                </span>
            </summary>
            <ul>
                {list.map((p) => (
                    <li
                        key={p.market + p.outcome}
                        data-here={p.market === market.id || undefined}
                    >
                        <span>
                            <strong>{p.name}</strong>
                            <small>{p.question}</small>
                        </span>
                        <bdi>
                            {count(p.shares)}
                            <small>for {money(p.cost)}</small>
                        </bdi>
                    </li>
                ))}
            </ul>
        </details>
    );
}

function Placed({
    trade,
    market,
    practice,
}: {
    trade: Quote & { name: string };
    market: Market;
    practice: Practice;
}) {
    const bought = trade.side === "buy";
    return (
        <div className="content placed">
            <svg className="tick" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
            <h2 id="trade-question" tabIndex={-1}>
                {bought
                    ? `${count(trade.shares)} ${trade.name}`
                    : `Sold for ${money(trade.total)}`}
            </h2>
            <p>
                {bought
                    ? `Bought at ${cents(
                          trade.price,
                          market.tick / 10
                      )} with practice money. They pay ${money(
                          trade.shares
                      )} if ${winning(trade.name)}.`
                    : `${count(trade.shares)} ${trade.name} at ${cents(
                          trade.price,
                          market.tick / 10
                      )}, in practice money.`}
            </p>
            <p className="balance-line">
                <span>Practice balance</span>
                <bdi>{money(practice.cash)}</bdi>
            </p>
        </div>
    );
}
