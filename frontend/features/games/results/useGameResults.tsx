import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { lobbyTokens as lobby } from "@styles/tokens";
import GamesService from "@api/games/_api";
import { readGameMessage } from "../contract/gameContract";
import type { GameRoom } from "../room/gameRoom";
import {
    GameResultLedger,
    isPartyResultPacket,
    judgeMatchResult,
    partyResultPacket,
    readPartyResultOutcome,
    readPartyResultPacket,
    resultMembers,
    resultOutcome,
    summarizeGameResult,
    type GameResult,
    type GameResultSummary,
    withSelfName,
} from "./gameResults";
import {
    leaderboardEligible,
    type Outcome,
    type PartyVerdict,
    type ResultReport,
} from "./resultTrust";
import { aboveDockBottom } from "@features/content-host/experienceChrome";
import { gameChrome } from "../interface/gameChrome";
import { GameGlass, GameMark } from "../interface/gameControls";
import type { AfterMatchState } from "./useAfterMatch";

const CARD_MS = 9000;
/** Long enough to agree on a rematch, or to stay with who you played. */
const CARD_SOCIAL_MS = 20_000;
/** Once its time is up, how soon it goes after someone leaves it. */
const CARD_LEFT_MS = 2000;
/** How much longer a cursor over it keeps it. */
const POINTED_MS = 30_000;
/** How long a match between members waits for the others' reports. */
export const AGREE_WAIT_MS = 5000;
const AGREE_POLL_MS = 100;
const REPORTED_MATCHES = 64;

interface Standing {
    name: string;
    played: number;
    wins: number;
}
interface Card {
    summary: GameResultSummary;
    /** The visitor's own match, or one a party member's page passed on. */
    from: "self" | "party";
    note: string;
    board: Standing[];
}

/**
 * The page's side of match results. Listens for the game's `result`
 * (read with `readGameMessage`), takes one valid result per match, records
 * it for a signed-in visitor, passes a summary to the party's room and
 * shows a short card. Answers the game with `result-status` through the
 * page's one sender, in the form the game speaks.
 *
 * A match between members of a party is reported by each of their pages
 * under one match id. The pages pass their outcome through the party's
 * room, and a result every player reported alike is "party-agreed"
 * (resultTrust.ts): only those count for the leaderboard. A match one
 * person played stays unverified.
 */
export function useGameResults(options: {
    game: string;
    /** True for a message that came from this game's frame. */
    fromGame: (event: MessageEvent) => boolean;
    /** GamePage's sender: takes `<id>:kind` and translates it for the game. */
    send: (message: object) => void;
    /**
     * False for a game whose results the site does not record yet (one
     * published from outside the repository, docs/games/publishing.md):
     * the card is shown and nothing is sent.
     */
    recorded?: boolean;
    /** Only a signed-in account has somewhere to keep results. */
    signedIn: () => boolean;
    /** The visitor's name as the page shows it to others. */
    selfName: () => string | undefined;
    /** The party's room, when the visitor is in one with the relay on. */
    partyRoom: GameRoom | null;
    /** The party room's roster, from the room server; null outside a party. */
    roster?: () => {
        self: string;
        members: ReadonlyArray<{ id: string; session: string }>;
    } | null;
    /** What can be done after a match (useAfterMatch.tsx), on the card. */
    after?: Pick<
        AfterMatchState,
        "node" | "held" | "news" | "social" | "urgent" | "busy" | "finish"
    >;
    /** The card went while it held the keyboard's focus. */
    onClosed?: () => void;
}) {
    const { game } = options;
    const live = useRef(options);
    live.current = options;
    const [card, setCard] = useState<Card | null>(null);
    const shown = useRef(new Set<string>());
    // What the other members' pages reported, by match id.
    const reports = useRef(new Map<string, ResultReport[]>());

    const { after } = options;
    // It stays while someone is on it, or an answer is on its way.
    const element = useRef<HTMLDivElement>(null);
    const pointed = useRef(false);
    const own = card?.from === "self";
    const stays = own && after?.social ? CARD_SOCIAL_MS : CARD_MS;
    useEffect(() => {
        if (!card || after?.held) return;
        // A cursor left lying there doesn't hold it for good.
        const patience = Date.now() + stays + POINTED_MS;
        const end = () => {
            const focused = document.activeElement as HTMLButtonElement | null;
            const used =
                (pointed.current && Date.now() < patience) ||
                (element.current?.contains(focused) && !focused.disabled);
            if (!used) return setCard(null);
            timer = setTimeout(end, CARD_LEFT_MS);
        };
        let timer = setTimeout(end, stays);
        return () => clearTimeout(timer);
    }, [card, after?.held, stays, after?.news]);
    useEffect(() => {
        after?.finish(own);
    }, [own, after?.finish]);
    // The next match is on: nothing of the last one stays over it.
    useEffect(() => {
        if (after?.busy) setCard(null);
    }, [after?.busy]);
    const shows = !!card || !!after?.urgent;
    useEffect(() => {
        if (!shows) pointed.current = false;
    }, [shows]);

    useEffect(() => {
        const ledger = new GameResultLedger();
        let disposed = false;
        const timers = new Set<ReturnType<typeof setTimeout>>();
        const status = (match: unknown, value: string, reason = "") =>
            live.current.send({
                type: `${game}:result-status`,
                match: typeof match === "string" ? match.slice(0, 64) : "",
                status: value,
                reason,
            });
        // The relay is rate limited and shared with the game's own packets.
        const tellParty = (
            summary: GameResultSummary,
            outcome: Outcome,
            tries = 12
        ) => {
            const room = live.current.partyRoom;
            if (disposed || !room || tries < 1) return;
            if (room.relay(partyResultPacket(summary, outcome))) return;
            const timer = setTimeout(() => {
                timers.delete(timer);
                tellParty(summary, outcome, tries - 1);
            }, 250);
            timers.add(timer);
        };
        const judge = (result: GameResult) =>
            judgeMatchResult(
                result,
                live.current.roster?.() ?? null,
                reports.current.get(result.match) ?? []
            );
        // A match between members: give their pages a moment to report.
        const settled = async (result: GameResult): Promise<PartyVerdict> => {
            const deadline = Date.now() + AGREE_WAIT_MS;
            for (;;) {
                const verdict = judge(result);
                if (
                    verdict.status !== "incomplete" ||
                    disposed ||
                    Date.now() >= deadline
                )
                    return verdict;
                await new Promise<void>((done) => {
                    const timer = setTimeout(() => {
                        timers.delete(timer);
                        done();
                    }, AGREE_POLL_MS);
                    timers.add(timer);
                });
            }
        };
        const receive = async (event: MessageEvent) => {
            if (
                !live.current.fromGame(event) ||
                readGameMessage(event.data?.type, game)?.kind !== "result"
            )
                return;
            const accepted = ledger.accept(event.data.result);
            if (accepted.ok === false) {
                console.warn(`[games] ${game} result refused:`, accepted.error);
                status(event.data.result?.match, "rejected", accepted.error);
                return;
            }
            const result = withSelfName(
                accepted.result,
                live.current.selfName()
            );
            const summary = summarizeGameResult(result);
            shown.current.add(summary.match);
            const base: Card = { summary, from: "self", note: "", board: [] };
            // The outcome as the game named it, before the page's own name.
            tellParty(summary, resultOutcome(accepted.result));
            if (live.current.recorded === false) {
                setCard({ ...base, note: "Results aren't kept for this game" });
                status(result.match, "unrecorded", "NOT_RECORDED");
                return;
            }
            if (!live.current.signedIn()) {
                setCard({ ...base, note: "Sign in to keep your results" });
                status(result.match, "unrecorded", "SIGNED_OUT");
                return;
            }
            setCard({ ...base, note: "Saving…" });
            try {
                const verdict =
                    resultMembers(result).length > 1
                        ? await settled(result)
                        : judge(result);
                if (disposed) return;
                const agreed = leaderboardEligible(verdict.trust);
                const saved = await GamesService.reportResult({
                    game,
                    result,
                    ...(agreed ? { agreedBy: verdict.members } : {}),
                });
                const { entries } = await GamesService.leaderboard({
                    game,
                }).catch(() => ({ entries: [] as Standing[] }));
                if (disposed) return;
                setCard((current) =>
                    current?.summary.match === summary.match
                        ? {
                              ...base,
                              note: !saved.recorded
                                  ? "Not saved"
                                  : agreed
                                  ? "Saved · agreed by your party"
                                  : "Saved · unverified",
                              board: entries.slice(0, 5),
                          }
                        : current
                );
                status(
                    result.match,
                    saved.recorded ? "recorded" : "unrecorded",
                    saved.reason ?? ""
                );
            } catch (error) {
                console.warn(`[games] ${game} result not saved:`, error);
                if (disposed) return;
                setCard((current) =>
                    current?.summary.match === summary.match
                        ? { ...base, note: "Not saved" }
                        : current
                );
                status(result.match, "unrecorded", "STORAGE_FAILED");
            }
        };
        window.addEventListener("message", receive);
        return () => {
            disposed = true;
            timers.forEach(clearTimeout);
            window.removeEventListener("message", receive);
        };
    }, [game]);

    /**
     * A packet from the party's room. Returns true when it was a page's
     * result packet, which must not be handed to the game.
     */
    const fromParty = useCallback((data: unknown, from = "") => {
        if (!isPartyResultPacket(data)) return false;
        const summary = readPartyResultPacket(data);
        // The sender is who the room says it is, never who the packet says.
        const member = live.current
            .roster?.()
            ?.members.find((m) => from && m.session === from)?.id;
        const outcome = readPartyResultOutcome(data);
        if (summary && member && outcome !== null) {
            const all = reports.current;
            if (!all.has(summary.match) && all.size >= REPORTED_MATCHES)
                all.delete(all.keys().next().value);
            const said = all.get(summary.match) ?? [];
            if (said.length < 16) said.push({ member, outcome });
            all.set(summary.match, said);
        }
        if (summary && !shown.current.has(summary.match)) {
            shown.current.add(summary.match);
            // Never over the visitor's own result.
            setCard(
                (current) =>
                    current ?? {
                        summary,
                        from: "party",
                        note: "From your party · unverified",
                        board: [],
                    }
            );
        }
        return true;
    }, []);

    // An ask from someone they played is shown even with no result to show.
    const node = shows && (
        <Result
            ref={element}
            // With buttons in it, only its words are read out as they change.
            role={after?.node ? "group" : "status"}
            aria-label={after?.node ? "Match result" : undefined}
            data-game-result={card?.from ?? "after"}
            data-game-overlay="result"
            onPointerEnter={() => {
                pointed.current = true;
            }}
            onPointerLeave={() => {
                pointed.current = false;
            }}
        >
            <Content>
                {card && (
                    <div role={after?.node ? "status" : undefined}>
                        <div
                            style={{
                                display: "flex",
                                alignItems: "baseline",
                                justifyContent: "space-between",
                                gap: 16,
                            }}
                        >
                            <strong style={{ fontSize: 15 }}>
                                {card.summary.headline}
                            </strong>
                            <span
                                style={{
                                    fontWeight: gameChrome.weight.bold,
                                    whiteSpace: "nowrap",
                                }}
                            >
                                {card.summary.score}
                            </span>
                        </div>
                        <div style={{ opacity: 0.7, marginTop: 2 }}>
                            {card.note}
                        </div>
                    </div>
                )}
                {card?.board.length > 0 && (
                    <ol
                        aria-label="Top players"
                        style={{
                            listStyle: "none",
                            margin: "10px 0 0",
                            padding: "8px 0 0",
                            borderTop: `1px solid ${gameChrome.color.line}`,
                        }}
                    >
                        {card.board.map((entry, index) => (
                            <li
                                key={index}
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    gap: 16,
                                }}
                            >
                                <span>
                                    {index + 1}. {entry.name}
                                </span>
                                <span style={{ opacity: 0.8 }}>
                                    {entry.wins}{" "}
                                    {entry.wins === 1 ? "win" : "wins"} ·{" "}
                                    {entry.played} played
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
                {(own || !card) && after?.node}
            </Content>
            {card && (
                <GameMark
                    aria-label="Dismiss result"
                    onClick={() => {
                        setCard(null);
                        options.onClosed?.();
                    }}
                    style={{ position: "absolute", top: -8, right: -8 }}
                >
                    ×
                </GameMark>
            )}
        </Result>
    );
    return { card: node || null, fromParty };
}

const Result = styled(GameGlass)`
    position: absolute;
    bottom: ${aboveDockBottom};
    right: max(${lobby.header.experienceGutter}px, env(safe-area-inset-right));
    width: ${lobby.panel.compactWidth}px;
    max-width: calc(100% - 48px);
    border-radius: ${gameChrome.radius.panel}px;
    font: ${gameChrome.font.text};
    @media (max-width: 680px) {
        right: max(16px, env(safe-area-inset-right));
        max-width: calc(100% - 32px);
    }
    @media (max-height: 500px) {
        width: 304px;
    }
`;

// Let a long leaderboard scroll without clipping the close button.
const Content = styled.div`
    box-sizing: border-box;
    max-height: calc(
        100svh - ${aboveDockBottom} - max(64px, env(safe-area-inset-top))
    );
    padding: 14px 16px;
    overflow: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
    @media (max-height: 500px) {
        padding: 10px 12px;
        display: grid;
        /* Keep the games within reach on a phone held sideways. */
        > ol {
            order: 1;
        }
    }
`;
