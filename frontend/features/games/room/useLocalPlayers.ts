import { useEffect, useRef } from "react";
import {
    localPlayers,
    sayToPlayers,
    setLocalLimit,
    subscribeLocalPlayers,
    type LocalPlayer,
} from "../../controller/localPlayers";
import { LOCAL_MAX } from "../../../../games/runtime/src/players";
import type { GameTrip } from "../contract/gameContract";
import {
    localId,
    localPacket,
    readLocalPacket,
    soloTrip,
    withLocalMembers,
    type LocalMember,
} from "./localParty";

/** The relay drops a packet sent too soon after another: try again. */
const RETRY_MS = 250;

/**
 * GamePage's half of several people on one computer: it adds them to the
 * trip the game sees, tells the game whose each controller is
 * (`pad-players`) and tells the rest of the party's pages. A game that says
 * nothing of `party.local` in game.json hears of nobody, and every
 * controller stays the visitor's.
 */
export function useLocalPlayers(options: {
    /** To the game, in the form it speaks. */
    post(kind: string, data: object): void;
    /** The game's trip changed. */
    changed(): void;
    visitor(): { name: string; pfp: string; avatarUrl: string };
    /** To the other pages of the party; null outside one. */
    relay: ((data: unknown) => boolean) | null;
}) {
    const latest = useRef(options);
    latest.current = options;
    const hook = useRef<ReturnType<typeof create>>();
    hook.current ||= create(() => latest.current);
    useEffect(() => {
        const local = hook.current;
        // Until the game has said how many it takes, nobody is asked.
        setLocalLimit(1);
        const stop = subscribeLocalPlayers(local.update);
        return () => {
            stop();
            local.stop();
            setLocalLimit(LOCAL_MAX);
        };
    }, []);
    return hook.current;
}

function create(now: () => Parameters<typeof useLocalPlayers>[0]) {
    let most = 1;
    let ready = false;
    let self = "";
    let told = "[]";
    let shared = "[]";
    let sessions = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const others = new Map<string, LocalMember[]>();
    const soloId = `local-${Math.random().toString(36).slice(2, 12)}`;

    const playing = (): LocalPlayer[] =>
        most > 1 ? localPlayers().players.slice(0, most - 1) : [];
    const mine = (): LocalMember[] =>
        playing().map(({ slot, avatar, pad }) => ({
            slot,
            avatar,
            away: pad < 0,
        }));

    const share = () => {
        clearTimeout(timer);
        timer = undefined;
        const { relay } = now();
        if (!relay) return;
        const members = mine();
        const text = JSON.stringify(members);
        if (text === shared) return;
        if (relay(localPacket(members))) shared = text;
        else timer = setTimeout(share, RETRY_MS);
    };
    const tellPads = () => {
        if (!ready || most < 2) return;
        const { spare } = localPlayers();
        const owner = self || "self";
        const players = [
            ...playing().map(({ slot, pad }) => ({
                id: localId(owner, slot),
                pad,
            })),
            ...spare.map((pad) => ({ id: "", pad })),
        ];
        const text = JSON.stringify(players);
        if (text === told) return;
        told = text;
        now().post("pad-players", { players });
    };
    const update = () => {
        now().changed();
        tellPads();
        share();
    };
    return {
        update,
        stop() {
            clearTimeout(timer);
        },
        /** What the game said of itself in `hello`. */
        declared(party: unknown) {
            const value = (party as { local?: unknown } | null)?.local;
            const next =
                Number.isInteger(value) && Number(value) > 1
                    ? Math.min(LOCAL_MAX, Number(value))
                    : 1;
            ready = true;
            // A new document knows nothing of what the last one was told.
            told = "[]";
            const first = next !== most;
            most = next;
            setLocalLimit(most);
            if (first) update();
            else tellPads();
        },
        /** The game listens now, whatever it missed while it loaded. */
        ready() {
            told = "[]";
            tellPads();
        },
        /** The game is on screen: say so when it can't take everyone. */
        revealed() {
            const { length } = localPlayers().players;
            if (!length || length < most) return;
            sayToPlayers(
                most < 2
                    ? "One player per computer here. Every controller plays as you."
                    : `Up to ${most} on one computer here.`
            );
        },
        /** The trip as the game gets it. `base` is the party's own, if any. */
        trip(base: GameTrip | null): GameTrip | null {
            const members = mine();
            if (!base) return soloTrip(soloId, now().visitor(), members);
            const id = base.roster?.self ?? "";
            if (id !== self) {
                self = id;
                queueMicrotask(tellPads);
            }
            // Someone arrived or came back: they haven't heard of ours.
            const here = (base.roster?.members ?? [])
                .map((one) => one.session)
                .filter(Boolean)
                .sort()
                .join();
            if (here !== sessions) {
                const more = here
                    .split(",")
                    .some((one) => one && !sessions.split(",").includes(one));
                sessions = here;
                if (more && members.length) {
                    shared = "";
                    queueMicrotask(share);
                }
            }
            return withLocalMembers(base, members, others);
        },
        /** True for a page's notice of who plays beside its sender. */
        relayed(from: string, data: unknown) {
            const members = readLocalPacket(data);
            if (!members) return false;
            others.set(from, members);
            now().changed();
            return true;
        },
        /** The room closed: nobody else's players are known any more. */
        left() {
            others.clear();
            self = sessions = "";
            shared = "[]";
            tellPads();
        },
    };
}
export type LocalPlayersLink = ReturnType<typeof useLocalPlayers>;
