import type { LobbyAvatarSource } from "@features/lobby/avatarSelection";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import {
    beginWorldTravel,
    finishWorldTravel,
    type LiveDeparture,
} from "./nativeWorldTravel";

interface Launch {
    character?: LobbyAvatarSource;
    depart(
        href: string,
        signal: AbortSignal,
        cue?: Promise<number>
    ): Promise<LiveDeparture | LobbyTravelView | undefined>;
    restore(): void;
}
let source: Launch | undefined;
export const consoleTravelReady = () => !!source;
let pending: { result: Promise<boolean>; signal?: AbortSignal } | undefined;

interface PartyCue {
    startAt: number;
    stayUntil: number;
    signal: AbortSignal;
    /** Escape and Back decline this call. A changed renderer does not. */
    onCancel?(): void;
}

async function waitForCue(at: number, signal: AbortSignal) {
    const delay = at - performance.now();
    if (signal.aborted || delay <= 0) return at;
    return new Promise<number>((resolve) => {
        const timer = window.setTimeout(done, delay);
        function done() {
            window.clearTimeout(timer);
            signal.removeEventListener("abort", done);
            resolve(at);
        }
        signal.addEventListener("abort", done, { once: true });
    });
}

/** A party call and the Play link both leave through the visible Home stage. */
export function registerConsoleTravel(stage: Launch) {
    source = stage;
    return () => {
        if (source === stage) source = undefined;
    };
}
export function launchConsoleGame(
    href: string,
    navigate: (href: string) => Promise<boolean>,
    party?: PartyCue
): Promise<boolean> | undefined {
    const stage = source;
    const game = /^\/games\/([a-z0-9_-]+)\/?(?:[?#]|$)/i.exec(href)?.[1];
    if (!stage || !game) return;
    if (party?.signal.aborted) return Promise.resolve(false);
    if (pending) {
        if (!party || pending.signal === party.signal) return pending.result;
        // A replacement call can arrive while the old cover is unwinding.
        // It needs its own destination, cue and navigation callback.
        const next = () => launchConsoleGame(href, navigate, party) ?? false;
        return pending.result.then(next, next);
    }
    const run = async () => {
        const controller = new AbortController();
        const { signal } = controller;
        let cover: ReturnType<typeof beginWorldTravel>;
        const stop = () => {
            if (signal.aborted) return;
            controller.abort();
            if (cover) finishWorldTravel(cover);
            stage.restore();
        };
        const cancel = () => {
            if (signal.aborted) return;
            stop();
            party?.onCancel?.();
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key === "Escape") cancel();
        };
        window.addEventListener("popstate", cancel);
        window.addEventListener("keydown", escape, true);
        party?.signal.addEventListener("abort", stop, { once: true });
        let view: LobbyTravelView | undefined;
        try {
            const cue = party && waitForCue(party.startAt, signal);
            const departure = await stage.depart(href, signal, cue);
            if (signal.aborted || source !== stage) {
                stop();
                return false;
            }
            if (departure && "mount" in departure) {
                view = departure.view;
                cover = beginWorldTravel(view, undefined, {
                    game: true,
                    live: departure,
                });
                // Play already started the route downloads. Only mount the
                // game (script evaluation, scene creation, shader compilation)
                // after the live avatar has presented the game's first pose.
                // Escape disposes the cover, which releases this wait too.
                await cover.align?.();
            } else view = departure as LobbyTravelView | undefined;
        } catch {
            /* A lost renderer can still open the game. */
        } finally {
            // Even a still or reduced-motion trip keeps the follower's
            // entire decision window. Escape and Stay release it immediately.
            if (party) await waitForCue(party.stayUntil, signal);
            party?.signal.removeEventListener("abort", stop);
            window.removeEventListener("popstate", cancel);
            window.removeEventListener("keydown", escape, true);
        }
        if (signal.aborted || source !== stage) {
            stop();
            return false;
        }
        if (!cover && view)
            cover = beginWorldTravel(view, undefined, { game: true });
        if (stage.character) {
            // Reduced motion skips the visual cover, but the visitor still
            // arrives in the outfit on Home. A direct URL has no such handoff.
            cover ??= beginWorldTravel(undefined, undefined, { covered: true });
            cover.fromHome = {
                game,
                character: stage.character,
            };
        }
        let completed = false;
        try {
            completed = await navigate(href);
            if (completed && cover && !cover.claimed) {
                // Route effects normally claim on commit. A redirect or a
                // missing game may never mount GamePage.
                const timer = setTimeout(() => {
                    if (!cover.claimed) finishWorldTravel(cover);
                }, 2000);
                void cover.done.then(() => clearTimeout(timer));
            }
            return completed;
        } finally {
            if (!completed) {
                // A rejected route also releases a preview promoted on Play.
                controller.abort();
                if (cover) finishWorldTravel(cover);
                if (source === stage) stage.restore();
            }
        }
    };
    const result = run().finally(() => {
        pending = undefined;
    });
    pending = { result, signal: party?.signal };
    return result;
}
