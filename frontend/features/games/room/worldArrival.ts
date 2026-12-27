/**
 * A game as the destination of a trip from another world (a gallery's
 * search, a portal, "take everyone"): the mirror of the lobby's arrival.
 *
 * The world the visitor left played the lobby's trip and covers the page
 * with its last frame, the visitor crouched on black
 * (utils/nativeWorldTravel.ts). The game page claims that trip, loads the
 * game under the cover, hands the game the trip's view as it would the
 * lobby's (`enter`, docs/games/contract.md), and lifts the cover when the
 * game has stood the visitor in that view. The cover never outlives a
 * failure, a stall or `WORLD_ARRIVAL_COVER_MS`.
 */
import { baseTokens as base } from "@styles/tokens";
import {
    finishWorldTravel,
    pendingWorldTravel,
} from "@utils/nativeWorldTravel";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";

/** The longest a trip's last frame stays over a game that is still loading. */
export const WORLD_ARRIVAL_COVER_MS = 25_000;
/** The cover's fade once the game stands the visitor in the trip's view. */
export const WORLD_ARRIVAL_FADE_MS = 320;

export interface WorldArrival {
    align?: () => Promise<void>;
    keepAvatar?: () => () => void;
    view: LobbyTravelView;
    /** Take the cover away: faded when the game is staged, at once (`now`)
     * when something went wrong. Safe to call again. */
    lift(now?: boolean): void;
}

/**
 * The trip this page is the destination of, claimed so nothing else ends
 * it, or null: no trip, one already claimed, one without a view, or a
 * page inside the lobby's own journey (the lobby stages that one).
 */
export function claimWorldArrival(
    inLobbyJourney: boolean
): WorldArrival | null {
    const trip = pendingWorldTravel();
    if (!trip || trip.claimed) return null;
    if (inLobbyJourney || !trip.view) {
        finishWorldTravel(trip);
        return null;
    }
    trip.claimed = true;
    let lifted = false;
    let rise = trip.rise;
    const end = () => finishWorldTravel(trip);
    const timer = setTimeout(() => lift(true), WORLD_ARRIVAL_COVER_MS);
    function lift(now = false) {
        if (lifted) return;
        lifted = true;
        clearTimeout(timer);
        if (pendingWorldTravel() !== trip) return;
        const cover = document.querySelector<HTMLElement>(
            "[data-world-travel]"
        );
        const still =
            now ||
            !cover?.animate ||
            window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        if (still) return end();
        if (rise) {
            // Keep the live rigs over the court until the game draws the
            // standing player. Never leave a stalled frame over the game.
            const cutoff = setTimeout(end, 1200);
            const release = () => {
                clearTimeout(cutoff);
                end();
            };
            try {
                rise().then(release, release);
            } catch {
                release();
            }
            return;
        }
        let frames: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
        if (trip.align) {
            // Swap rigs in one frame. Even a small difference between game
            // and lobby idle phases would double the head on a crossfade.
            // Let the light open from the player to the edges of the pitch.
            cover
                .querySelectorAll<HTMLElement>("canvas, [data-hold-halo]")
                .forEach((part) => {
                    part.style.display = "none";
                });
            cover.style.background = `radial-gradient(ellipse 24vh 42vh at 50% 55%, transparent 58%, ${base.color.black} 106%)`;
            cover.style.transformOrigin = "50% 55%";
            frames = [
                { transform: "scale(1)", opacity: 1 },
                { transform: "scale(3)", opacity: 0 },
            ];
        }
        try {
            const fade = cover.animate(frames, {
                duration: WORLD_ARRIVAL_FADE_MS,
                easing: "ease-out",
                fill: "forwards",
            });
            cover.style.pointerEvents = "none";
            fade.finished.then(end, end);
        } catch {
            // An unavailable animation must not block the game's "entered".
            end();
        }
    }
    return {
        view: trip.view,
        keepAvatar:
            trip.keepAvatar &&
            (() => {
                const retained = trip.keepAvatar();
                rise = retained.rise;
                return retained.standing;
            }),
        lift,
        // The stage and game can load concurrently. The lens reaches the
        // shared handoff only after the destination has drawn.
        align: trip.reveal ?? trip.align,
    };
}
