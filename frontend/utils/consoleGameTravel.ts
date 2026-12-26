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
        signal: AbortSignal
    ): Promise<LiveDeparture | LobbyTravelView | undefined>;
    restore(): void;
}
let source: Launch | undefined;
export const consoleTravelReady = () => !!source;
let pending: Promise<boolean> | undefined;

/** A party call and the Play link both leave through the visible Home stage. */
export function registerConsoleTravel(stage: Launch) {
    source = stage;
    return () => {
        if (source === stage) source = undefined;
    };
}
export function launchConsoleGame(
    href: string,
    navigate: (href: string) => Promise<boolean>
) {
    const stage = source;
    const game = /^\/games\/([a-z0-9_-]+)\/?(?:[?#]|$)/i.exec(href)?.[1];
    if (!stage || !game) return;
    if (pending) return pending;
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
        const escape = (e: KeyboardEvent) => {
            if (e.key === "Escape") stop();
        };
        window.addEventListener("popstate", stop);
        window.addEventListener("keydown", escape, true);
        let view: LobbyTravelView | undefined;
        try {
            const departure = await stage.depart(href, signal);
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
                // Let the camera start on Home before route work competes
                // with the first frames. Escape still cancels during the move.
                await new Promise<void>((resolve) => {
                    const timer = setTimeout(resolve, 520);
                    signal.addEventListener(
                        "abort",
                        () => {
                            clearTimeout(timer);
                            resolve();
                        },
                        { once: true }
                    );
                });
            } else view = departure as LobbyTravelView | undefined;
        } catch {
            /* A lost renderer can still open the game. */
        } finally {
            window.removeEventListener("popstate", stop);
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
                if (cover) finishWorldTravel(cover);
                if (source === stage) stage.restore();
            }
        }
    };
    pending = run().finally(() => {
        pending = undefined;
    });
    return pending;
}
