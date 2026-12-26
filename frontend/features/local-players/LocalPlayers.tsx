import {
    createContext,
    useContext,
    useEffect,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { withChunkReload } from "@utils/browser/chunkReload";
import { useCyberTranslation } from "@components/context/I18nContext";
import {
    freeSlot,
    joinLocalPlayer,
    localPlayers,
    noLocalPlayers,
    removeLocalPlayer,
    subscribeLocalPlayers,
} from "@features/controller/localPlayers";
import { nintendoButtons } from "../../../games/runtime/src/pad";
import { LOCAL_MAX } from "../../../games/runtime/src/players";

export interface Player {
    controller: number;
    name: string;
    characterId?: string;
}

export interface PairCode {
    url: string;
    expiresAt: number;
    screen?: string;
}

/** Controlled by the lobby. Only additional seats are listed. No credentials. */
export interface LocalSession {
    players: readonly Player[];
    guest(controller: number, characterId?: string): Promise<void> | void;
    remove(controller: number): Promise<void> | void;
    /** Show an expiring link, then resolve when the approved player joins. */
    pair?(
        controller: number,
        show: (code: PairCode) => void,
        signal: AbortSignal,
        characterId?: string
    ): Promise<void>;
}

interface Controls {
    devices: number[];
    host?: number;
    active: boolean;
    prompting: boolean;
    nextSlot: number;
    open: (controller?: number) => void;
    session: LocalSession;
}

const Local = createContext<Controls | null>(null);
export const useLocalPlayers = () => useContext(Local);

const Setup = dynamic(
    withChunkReload(() => import("./PlayerSetup")),
    { ssr: false }
);

/** So that the setup opens on the press, not after a download. */
export const warmPlayerSetup = () =>
    void import("./PlayerSetup").catch(() => {
        // Opening it tries again, and says so if that fails too.
    });

export function controllers() {
    try {
        return Array.from(navigator.getGamepads?.() ?? [])
            .filter(
                (pad) => pad?.mapping === "standard" && pad.connected !== false
            )
            .map(nintendoButtons);
    } catch {
        return [];
    }
}

export function LocalPlayersProvider({
    children,
    session,
    enabled,
    phonePairing,
    shade = true,
    onOpen,
}: {
    children: ReactNode;
    session?: LocalSession;
    enabled: boolean;
    phonePairing?: boolean;
    /** Dims the page beside the setup. Off where the players stand on it. */
    shade?: boolean;
    /** Makes room for the setup. What it returns is where Back goes. */
    onOpen?: () => (() => void) | undefined;
}) {
    const { t } = useCyberTranslation();
    const [devices, setDevices] = useState<number[]>([]);
    const [setup, setSetup] = useState<{
        controller?: number;
        back?: () => void;
    }>();
    const state = useSyncExternalStore(
        subscribeLocalPlayers,
        localPlayers,
        noLocalPlayers
    );
    // Keep unplugged seats distinct even though all have pad === -1.
    const controllerId = ({ pad, slot }: { pad: number; slot: number }) =>
        pad < 0 ? -slot : pad;
    const party: LocalSession = session ?? {
        players: state.players.map((player) => ({
            controller: controllerId(player),
            name:
                player.displayName ||
                t("Guest {number}", { number: player.slot }),
            characterId: player.avatar,
        })),
        guest: joinLocalPlayer,
        pair: phonePairing
            ? async (...args) => {
                  const { pairController } = await import("./pairController");
                  return pairController(...args);
              }
            : undefined,
        remove(controller: number) {
            const player = state.players.find(
                (p) => controllerId(p) === controller
            );
            if (player) removeLocalPlayer(player.slot);
        },
    };
    const nextSlot = session
        ? session.players.length + 2 <= LOCAL_MAX
            ? session.players.length + 2
            : 0
        : freeSlot();
    useEffect(() => {
        if (!enabled) {
            setSetup(undefined);
            return;
        }
        const refresh = () => {
            const pads = controllers().map((p) => p.index);
            // Preserve the first controller when a lower index comes online.
            setDevices((old) => [
                ...old.filter((i) => pads.includes(i)),
                ...pads.filter((i) => !old.includes(i)),
            ]);
        };
        refresh();
        window.addEventListener("gamepadconnected", refresh);
        window.addEventListener("gamepaddisconnected", refresh);
        window.addEventListener("pageshow", refresh);
        return () => {
            window.removeEventListener("gamepadconnected", refresh);
            window.removeEventListener("gamepaddisconnected", refresh);
            window.removeEventListener("pageshow", refresh);
        };
    }, [enabled]);
    const host = devices.find(
        (i) => !party.players.some((p) => p.controller === i)
    );
    const shared = devices.length > 1;
    useEffect(() => {
        if (shared) warmPlayerSetup();
    }, [shared]);
    const close = () => setSetup(undefined);
    return (
        <Local.Provider
            value={{
                session: party,
                devices,
                host,
                nextSlot,
                prompting: !!(state.adding || state.asking),
                active: !!setup,
                open: (controller) =>
                    setSetup({ controller, back: onOpen?.() }),
            }}
        >
            {children}
            {enabled && setup && (
                <Setup
                    initial={setup.controller}
                    shade={shade}
                    back={
                        setup.back &&
                        (() => {
                            close();
                            setup.back();
                        })
                    }
                    close={close}
                />
            )}
        </Local.Provider>
    );
}
