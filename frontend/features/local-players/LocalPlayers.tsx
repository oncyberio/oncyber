import {
    createContext,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { withChunkReload } from "@utils/browser/chunkReload";
import { useCyberTranslation } from "@components/context/I18nContext";

export interface Player {
    controller: number;
    name: string;
    characterId?: string;
}

export interface PairCode {
    url: string;
    expiresAt: number;
}

/** Controlled by the lobby. Only additional seats are listed. No credentials. */
export interface LocalSession {
    players: readonly Player[];
    guest(controller: number): Promise<void> | void;
    remove(controller: number): Promise<void> | void;
    /** Show an expiring link, then resolve when the approved player joins. */
    pair?(
        controller: number,
        show: (code: PairCode) => void,
        signal: AbortSignal
    ): Promise<void>;
}

interface Controls {
    devices: number[];
    host?: number;
    active: boolean;
    open: (controller?: number) => void;
    session: LocalSession;
}

const Local = createContext<Controls | null>(null);
export const useLocalPlayers = () => useContext(Local);

const Setup = dynamic(
    withChunkReload(() => import("./PlayerSetup")),
    { ssr: false }
);

export function controllers() {
    try {
        return Array.from(navigator.getGamepads?.() ?? []).filter(
            (pad) => pad?.mapping === "standard" && pad.connected !== false
        );
    } catch {
        return [];
    }
}

export function LocalPlayersProvider({
    children,
    session,
    enabled,
}: {
    children: ReactNode;
    session?: LocalSession;
    enabled: boolean;
}) {
    const { t } = useCyberTranslation();
    const [devices, setDevices] = useState<number[]>([]);
    const [setup, setSetup] = useState<{ controller?: number }>();
    // Before the multiplayer adapter mounts, guests can try the layout for
    // this visit. These labels are private to the home and lobby UI.
    const [guests, setGuests] = useState<number[]>([]);
    const party = session ?? {
        players: guests.map((controller, index) => ({
            controller,
            name: t("Guest {number}", { number: index + 2 }),
        })),
        guest(controller: number) {
            setGuests((old) =>
                old.includes(controller) ? old : [...old, controller]
            );
        },
        remove(controller: number) {
            setGuests((old) => old.filter((i) => i !== controller));
        },
    };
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
    return (
        <Local.Provider
            value={{
                session: party,
                devices,
                host,
                active: !!setup,
                open: (controller) => setSetup({ controller }),
            }}
        >
            {children}
            {enabled && setup && (
                <Setup
                    initial={setup.controller}
                    close={() => setSetup(undefined)}
                />
            )}
        </Local.Provider>
    );
}
