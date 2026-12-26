import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import { beginWorldTravel, finishWorldTravel } from "./nativeWorldTravel";

interface Launch {
    depart(href: string): Promise<LobbyTravelView | undefined>;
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
    if (!stage || !/^\/games\/[a-z0-9_-]+\/?(?:[?#]|$)/i.test(href)) return;
    if (pending) return pending;
    const run = async () => {
        let cancelled = false;
        const stop = () => {
            cancelled = true;
            stage.restore();
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key === "Escape") stop();
        };
        window.addEventListener("popstate", stop);
        window.addEventListener("keydown", escape, true);
        let view: LobbyTravelView | undefined;
        try {
            view = await stage.depart(href);
        } catch {
            /* A lost renderer can still open the game. */
        } finally {
            window.removeEventListener("popstate", stop);
            window.removeEventListener("keydown", escape, true);
        }
        if (cancelled || source !== stage) return false;
        const cover = view && beginWorldTravel(view, undefined, { game: true });
        let completed = false;
        try {
            completed = await navigate(href);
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
