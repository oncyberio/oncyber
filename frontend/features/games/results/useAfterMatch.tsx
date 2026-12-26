import {
    useCallback,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import GamesService from "@api/games/_api";
import {
    localPlayers,
    subscribeLocalPlayers,
} from "@features/controller/localPlayers";
import { playersHere } from "@features/landing-carousel/console/homeAction";
import { coverSources } from "@features/landing-carousel/coverSources";
import { usePartyLine } from "@features/party/partyLine";
import type { LandingCard } from "@features/landing-carousel/types";
import { recommendedGames } from "../discovery/recommendedGames";
import { actionHref, gameIdOf, primaryAction } from "../discovery/rankGames";
import { useGameActivity } from "../discovery/useGameActivity";
import { staffPickGameCards } from "../interface/staffPickCards";
import type { GameMenuItem } from "../contract/gameMenu";
import type { GameRoom } from "../room/gameRoom";
import {
    StayInbox,
    isPartyCode,
    isStayPacket,
    stayPacket,
    type StayOffer,
} from "../room/stayTogether";
import { TableWatch } from "../room/tableWatch";
import AfterMatch from "./AfterMatch";

/** Ids of the page's own rows, in the Oncyber menu and beside the game's in More. */
const ROW = {
    stop: "page-stop-looking",
    rematch: "page-rematch",
    stay: "page-stay-together",
} as const;

const names = (list: string[]) =>
    list.length < 2
        ? list[0] ?? ""
        : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

type Stay = "" | "asking" | "asked" | "failed" | "joined";

/**
 * Before and after a match, as the page draws it: the search for players
 * (its Cancel, and Find match from the home), then Rematch, Stay together
 * and games to try on the card of a finished one. GamePage hands it the room
 * and shows what it returns.
 */
export function useAfterMatch({
    game,
    room,
    inParty,
    go,
    focusGame,
    byPad,
}: {
    game: string;
    room: GameRoom | null;
    /** The people here came as one party already. */
    inParty: boolean;
    /** Opens another page. */
    go(href: string): void;
    /** Gives the keyboard back to the game. */
    focusGame(): void;
    /** D-pad down leads from this game to the page's own buttons. */
    byPad?: boolean;
}) {
    const [watch] = useState(() => new TableWatch());
    const { search, match, playing } = useSyncExternalStore(
        watch.subscribe,
        watch.read,
        watch.read
    );
    const party = usePartyLine();
    const line = party?.supported ? party : null;

    // Ask for games only when the visitor's own result is on screen.
    const [finished, setFinished] = useState(false);
    const [games, setGames] = useState<LandingCard[]>([]);
    useEffect(() => {
        if (!finished || games.length) return;
        let current = true;
        Promise.resolve()
            .then(() => GamesService.discover({}))
            .then((found) => {
                if (current) setGames(staffPickGameCards(found?.games));
            })
            .catch(() => {});
        return () => {
            current = false;
        };
    }, [finished, games.length]);
    const local = useSyncExternalStore(
        subscribeLocalPlayers,
        () => (finished ? localPlayers().players.length : 0),
        () => 0
    );
    const partySize = playersHere(line, local);
    const view = line?.view;
    const leader = view?.members.find((member) => member.leader);
    const online = inParty || view?.members.length > 1;
    const follows = online && view && !view.leader;
    // Room arrival can precede the party connection. Never send someone
    // on a solo trip while the group or its leader is still being resolved.
    const mayChoose = online
        ? view?.leader && line.lasting && line.status === "connected"
        : line?.status !== "connecting";
    const choosing = finished && !playing && !search && mayChoose;
    const activity = useGameActivity(
        choosing && games.length > 0 && partySize === 1
    );
    const discovery = { partySize, activity };

    // Staying together: this player's own ask, and the others'.
    const [stay, setStay] = useState<Stay>("");
    const [offers, setOffers] = useState<StayOffer[]>([]);
    const [joining, setJoining] = useState<"" | "joining" | "failed">("");
    const matchKey = match ? `${match.activity}:${match.table}` : "";
    useEffect(() => {
        setStay("");
        setOffers([]);
        setJoining("");
    }, [matchKey]);
    const inbox = useRef(new StayInbox());
    const live = useRef({ match, canJoin: false });
    live.current = { match, canJoin: !!line && !inParty };
    useEffect(() => {
        if (!room) return;
        room.onDirect = (from, data) => {
            if (!isStayPacket(data)) return false;
            const { match, canJoin } = live.current;
            const offer = inbox.current.read(from, data, match, Date.now());
            if (offer && canJoin)
                setOffers((all) => [
                    ...all.filter((other) => other.from !== offer.from),
                    offer,
                ]);
            return true;
        };
        return () => {
            room.onDirect = null;
        };
    }, [room]);
    useEffect(() => {
        if (!offers.length) return;
        const soonest = Math.min(...offers.map((offer) => offer.until));
        const timer = setTimeout(
            () =>
                setOffers((all) =>
                    all.filter((offer) => offer.until > Date.now())
                ),
            Math.max(0, soonest - Date.now()) + 50
        );
        return () => clearTimeout(timer);
    }, [offers]);

    // The code arrives with the party's own view, a moment after `create`.
    const code = line?.view?.joinCode;
    useEffect(() => {
        if (stay !== "asking" || !match || !room || !isPartyCode(code)) return;
        const packet = stayPacket(match.table, code);
        const reached = match.others.filter((other) =>
            room.sendDirect(other.session, packet)
        );
        setStay(reached.length ? "asked" : "failed");
    }, [stay, code, match, room]);
    useEffect(() => {
        if (stay !== "asking") return;
        const timer = setTimeout(() => setStay("failed"), 10_000);
        return () => clearTimeout(timer);
    }, [stay]);
    const settled = !!stay && stay !== "failed";
    const stayTogether = () => {
        if (!line || !match || settled) return;
        setStay("asking");
        if (!line.view) line.create().catch(() => setStay("failed"));
    };
    const join = (offer: StayOffer) => {
        if (!line || joining === "joining") return;
        setJoining("joining");
        line.joinByCode(offer.code).then(
            () => {
                setJoining("");
                setOffers([]);
                setStay("joined");
            },
            () => setJoining("failed")
        );
    };

    const [stuck, setStuck] = useState(false);
    const picks =
        choosing && joining !== "joining" && stay !== "asking"
            ? recommendedGames(games, game, discovery)
            : [];
    const suggestions = picks.map((card) => {
        const { title, href } = card;
        const id = gameIdOf(card);
        const action = primaryAction(card, discovery);
        return {
            id,
            title,
            covers: coverSources(card),
            label: online ? "Play together" : action.label,
            onPress() {
                setStuck(false);
                if (online) {
                    void line
                        .play({ id, title, href })
                        .catch(() => setStuck(true));
                } else go(actionHref(card, action));
            },
        };
    });

    // The offer of a rematch runs out by itself.
    const [now, setNow] = useState(0);
    const rematch = match?.rematch ?? null;
    useEffect(() => {
        if (!rematch) return;
        setNow(Date.now());
        const timer = setTimeout(
            () => setNow(Date.now()),
            Math.max(0, rematch.endsAt - Date.now()) + 50
        );
        return () => clearTimeout(timer);
    }, [rematch]);
    const open = !!rematch && !rematch.closed && now < rematch.endsAt;
    const others = match?.others ?? [];
    const named = (ids: string[]) =>
        names(others.filter(({ id }) => ids.includes(id)).map((o) => o.name));
    const asking = named(rematch?.wants ?? []);
    const waitingFor = named(
        (rematch?.here ?? []).filter((id) => !rematch.wants.includes(id))
    );
    const askRematch = () => watch.rematch(!rematch?.wanted);
    const canStay = !!line && !inParty && others.length > 0;

    const note =
        joining === "failed"
            ? "Couldn’t join that party. Try again."
            : stay === "failed"
            ? "Couldn’t reach them. Try again."
            : stuck
            ? "Couldn’t take your party there. Try again."
            : open && rematch.wanted && waitingFor
            ? `Waiting for ${waitingFor}…`
            : open && asking && !rematch.wanted
            ? `${asking} ${
                  rematch.wants.length > 1 ? "want" : "wants"
              } a rematch`
            : rematch?.closed === "gone" && !playing
            ? `${named(others.map((o) => o.id)) || "They"} moved on`
            : stay === "asked" && canStay
            ? "They can join your party now"
            : stay === "joined"
            ? "You’re in their party"
            : follows && leader
            ? `${leader.name} picks the next game`
            : "";

    const node =
        match || suggestions.length || (finished && follows && leader) ? (
            <AfterMatch
                onLost={focusGame}
                byPad={byPad}
                note={note}
                offers={offers.map((offer) => ({
                    id: offer.from,
                    text: `${offer.name} wants to stay together`,
                    join: () => join(offer),
                }))}
                joining={joining === "joining"}
                rematch={
                    rematch && {
                        onPress: askRematch,
                        pressed: open && rematch.wanted,
                        disabled: !open,
                    }
                }
                stay={
                    canStay
                        ? {
                              onPress: stayTogether,
                              label:
                                  stay === "asked"
                                      ? "Asked"
                                      : stay === "joined"
                                      ? "Together"
                                      : undefined,
                              disabled: settled,
                          }
                        : null
                }
                games={suggestions}
                partySize={partySize}
            />
        ) : null;

    // The Oncyber menu lists these too (Start, or its button), and so does
    // More: whatever the page's lines offer is never only in them.
    const rows: (GameMenuItem & { run(): void })[] = [
        ...(search
            ? [
                  {
                      id: ROW.stop,
                      label: "Stop looking for players",
                      run: () => watch.stop(),
                  },
              ]
            : []),
        ...(open
            ? [
                  {
                      id: ROW.rematch,
                      label: rematch.wanted ? "Cancel rematch" : "Rematch",
                      run: askRematch,
                  },
              ]
            : []),
        ...(offers[0]
            ? [
                  {
                      id: ROW.stay,
                      label: "Join their party",
                      run: () => join(offers[0]),
                  },
              ]
            : canStay && !stay
            ? [{ id: ROW.stay, label: "Stay together", run: stayTogether }]
            : []),
        ...suggestions.map(({ id, title, onPress }) => ({
            id: `page-game-${id}`,
            label: `Play ${title}`,
            run: onPress,
        })),
    ];
    const menu = useRef(rows);
    menu.current = rows;
    const select = useCallback((id: string) => {
        const row = menu.current.find((one) => one.id === id);
        row?.run();
        return !!row;
    }, []);

    return {
        watch,
        search,
        playing,
        node,
        /** The next one is under way, or being looked for. */
        busy: playing || !!search,
        /** They wait for an answer themselves: the card stays up for it. */
        held:
            (open && rematch.wanted) ||
            stay === "asking" ||
            joining === "joining",
        /** Changes as the others ask for something: time to read it again. */
        news: `${rematch?.wants.length ?? 0}:${offers.length}`,
        /** There is someone to play again or stay with. */
        social: !!match && (!!rematch || canStay),
        /** An ask that must be seen even where no result card is. */
        urgent: offers.length > 0,
        rows: rows.map(({ id, label }) => ({ id, label })),
        select,
        /** Whether the visitor's own result is on screen. */
        finish: setFinished,
    };
}
export type AfterMatchState = ReturnType<typeof useAfterMatch>;
