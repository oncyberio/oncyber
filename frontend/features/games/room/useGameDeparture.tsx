import { useContext, useEffect, useRef, useState, type RefObject } from "react";
import { UserContext } from "@components/context/UserContext";
import { fromFrame } from "../../frame/frameOrigin";
import {
    returnWithParty,
    usePartyReturn,
    type PartyReturn,
} from "@features/party/partyLine";
import { useRouter } from "next/router";
import { requestLobbyDestinationBack } from "@utils/lobbyDestinationBridge";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import {
    loadReturnFigure,
    prepareConsoleReturn,
} from "@utils/consoleGameReturn";
import { createGameDeparture, type DepartureReason } from "./gameDeparture";
import {
    announcePartyLeave,
    offerPartyLeave,
    partyLeaveText,
    readPartyLeave,
    type PartyLeaveOffer,
} from "./gamePartyLeave";
import type { GameRoom } from "./gameRoom";
import { readGameMessage } from "../contract/gameContract";
import { gameChrome } from "../interface/gameChrome";
import { ActionButton, GameGlass } from "../interface/gameControls";

const OFFER_MS = 30_000;
/**
 * The game's last frame is the avatar alone on black. A trip that has not
 * left this page by now is made by the browser itself, so a route change
 * that never answers cannot strand the visitor there. Shorter than a
 * game holds its last frame (`DEPARTURE_HOLD_MS` in the runtime).
 */
export const LEAVE_FORCE_MS = 8000;
/**
 * Leaving for GamePage: the departure handshake with the game, the trip
 * back to the lobby, and the party's offer to follow. See
 * docs/games/departure.md.
 */
export function useGameDeparture(options: {
    game: string;
    frame: RefObject<HTMLIFrameElement>;
    /** GamePage's way out to the game: the kind goes in the form the game speaks. */
    post(kind: string, data?: object): void;
    ready: boolean;
    room: GameRoom | null;
    inParty: boolean;
    name: string;
}) {
    const router = useRouter();
    const user = useContext(UserContext);
    const latest = useRef({ ...options, user });
    latest.current = { ...options, user };
    const cover = useRef<ReturnType<typeof prepareConsoleReturn>>();
    const [leaving, setLeaving] = useState(false);
    // Let the game draw and the visitor stand up before warming the chunk.
    // Loading the module doesn't create a renderer or request an avatar.
    useEffect(() => {
        if (!options.ready || leaving) return;
        const warm = () => {
            if (
                !document.hidden &&
                connectionAllowsPrefetch((navigator as any).connection) &&
                !window.matchMedia?.("(prefers-reduced-motion: reduce)")
                    ?.matches
            )
                void loadReturnFigure()
                    .then(async (module) => {
                        await module?.warmReturnPreview(latest.current.user);
                    })
                    .catch(() => {});
        };
        let idle: number | undefined;
        const timer = window.setTimeout(() => {
            if (window.requestIdleCallback)
                idle = window.requestIdleCallback(warm);
            else warm();
        }, 1500);
        return () => {
            clearTimeout(timer);
            if (idle !== undefined) window.cancelIdleCallback?.(idle);
        };
    }, [options.ready, leaving]);
    const [offer, setOffer] = useState<PartyLeaveOffer | null>(null);
    const reason = useRef<DepartureReason>("self");
    const navigation = useRef(0);
    const force = useRef<ReturnType<typeof setTimeout>>();
    // The trip is off and the visitor is in the game again: the page's own
    // controls come back, and the keys go to the game.
    const stay = useRef(() => {
        navigation.current++;
        clearTimeout(force.current);
        cover.current?.finish();
        setLeaving(false);
        latest.current.frame.current?.focus();
    });
    const departure = useRef<ReturnType<typeof createGameDeparture>>();
    departure.current ||= createGameDeparture({
        post: (kind, data = {}) => latest.current.post(kind, data),
        ready: () => latest.current.ready,
        resumed: () => stay.current(),
    });

    useEffect(() => {
        const receive = (event: MessageEvent) => {
            const { frame, game } = latest.current;
            if (!fromFrame(event, frame.current)) return;
            const kind = readGameMessage(event.data?.type, game)?.kind;
            if (kind) departure.current.receive(kind, event.data);
        };
        window.addEventListener("message", receive);
        return () => {
            navigation.current++;
            window.removeEventListener("message", receive);
            clearTimeout(force.current);
            cover.current?.cancelPreparation();
            departure.current.cancel();
        };
    }, []);

    useEffect(() => {
        if (!offer) return;
        const timer = setTimeout(() => setOffer(null), OFFER_MS);
        return () => clearTimeout(timer);
    }, [offer]);

    const leave = useRef(
        (
            why: DepartureReason = "self",
            target: PartyReturn = "home",
            following = false
        ) => {
            if (departure.current.started) return;
            const { room, inParty, name } = latest.current;
            reason.current = why;
            document.exitPointerLock?.();
            setLeaving(true);
            setOffer(null);
            // Tell the party first: the room closes when this page goes away.
            const together =
                following ||
                (inParty && why === "self" && returnWithParty(target));
            if (inParty && room && !together)
                announcePartyLeave((data) => room.relay(data), name);
            // In a lobby trip the bridge runs `depart` below, then goes back.
            // A standalone game returns to the console home, not an extra 3D lobby.
            if (requestLobbyDestinationBack()) return;
            const href = target === "lobby" ? "/?lobby=1" : "/";
            void router.prefetch?.(href)?.catch(() => {});
            const figure =
                target === "home" && latest.current.ready
                    ? loadReturnFigure()
                    : undefined;
            if (figure)
                void figure
                    .then(async (module) => {
                        await module?.warmReturnPreview(latest.current.user);
                    })
                    .catch(() => {});
            const trip = departure.current;
            const attempt = ++navigation.current;
            const cancelled = () => {
                // A replacement which unmounted this page already owns the visit.
                setTimeout(() => {
                    if (attempt !== navigation.current) return;
                    trip.callOff();
                    stay.current();
                }, 0);
            };
            void trip.stage(why).then(async (view) => {
                // Back also works during loading, before there is a frame to stage.
                if (attempt !== navigation.current) return;
                const { game, user } = latest.current;
                const shot =
                    view && figure
                        ? prepareConsoleReturn(game, view, user, figure)
                        : undefined;
                if (shot) {
                    cover.current = shot;
                    await shot.ready;
                    if (attempt !== navigation.current || !shot.route()) return;
                }
                force.current = setTimeout(
                    () => window.location.replace(href),
                    LEAVE_FORCE_MS
                );
                try {
                    if ((await router.replace(href)) !== false) return;
                } catch {
                    // A cancelled Next route may reject or resolve with false.
                }
                shot?.finish();
                cancelled();
            });
        }
    );

    usePartyReturn((target) => leave.current("party", target, true));

    return {
        /** Start the trip back. Every exit goes through here. */
        leave: leave.current,
        /** For `registerLobbyDestinationEntry`: the game's last view. */
        depart: () => departure.current.stage(reason.current),
        /** True for a relayed packet that was a party notice, not the game's. */
        relayed(from: string, data: unknown) {
            const notice = readPartyLeave(data);
            if (!notice) return false;
            if (!departure.current.started)
                setOffer((current) => offerPartyLeave(current, from, notice));
            return true;
        },
        leaving,
        offer: offer && !leaving && (
            <GameGlass
                role="alertdialog"
                data-game-overlay="party-leave"
                aria-label="Your party is leaving"
                style={{
                    position: "absolute",
                    left: "50%",
                    bottom: 32,
                    transform: "translateX(-50%)",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 8px 8px 18px",
                    borderRadius: gameChrome.radius.pill,
                    whiteSpace: "nowrap",
                    maxWidth: "calc(100vw - 32px)",
                }}
            >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                    {partyLeaveText(offer)}
                </span>
                <ActionButton
                    $variant="white"
                    $shape="pill"
                    onClick={() => leave.current("party")}
                >
                    Follow
                </ActionButton>
                <ActionButton
                    $shape="pill"
                    onClick={() => {
                        setOffer(null);
                        latest.current.frame.current?.focus();
                    }}
                >
                    Stay
                </ActionButton>
            </GameGlass>
        ),
    };
}
