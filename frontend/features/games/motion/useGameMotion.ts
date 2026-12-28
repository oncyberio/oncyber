import { useEffect, useRef } from "react";
import { readGameMessage } from "../contract/gameContract";
import {
    kitLocomotion,
    LOBBY_MOTION_FILES,
    MOTION_SETS,
    type LobbyClips,
    type MotionSet,
} from "./lobbyClips";

/** What a game says to ask for a set of clips, and what the page answers with. */
export const MOTION_KIND = "motion";

/**
 * What the page adds to the `identity` it sends a game: it hands the
 * lobby's clips over, so the game may ask (games/runtime/src/motion.ts).
 */
export const MOTION_OFFER = { motion: true } as const;

type Fetch = (url: string) => Promise<Response>;

// Keep one Home selection warm across the route change. The game's motion
// client stops listening after eight seconds (games/runtime/src/motion.ts).
const KEEP_MOTION_MS = 60_000;
const LOAD_MOTION_MS = 7_000;
let locomotion: Promise<LobbyClips> | undefined;

/** Home calls this when idle. A failed warmup leaves the first game free
 * to try again. Emotes are only fetched when a game asks for them. */
export async function warmGameMotion() {
    if (typeof window === "undefined") return;
    await loadLobbyMotion("locomotion").catch(() => {});
}

/**
 * The lobby's clips for one set, from the files the lobby itself loads (so
 * they are in the visitor's cache already when they came through the
 * lobby, and stay there for the next game).
 */
export function loadLobbyMotion(set: MotionSet, fetchFile?: Fetch) {
    if (fetchFile || set !== "locomotion")
        return readMotion(set, fetchFile ?? ((url) => fetch(url)));
    if (locomotion) return locomotion;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error("MOTION_TIMEOUT")),
            LOAD_MOTION_MS
        );
    });
    const load = readMotion(set, (url) =>
        fetch(url, { signal: request.signal })
    );
    locomotion = Promise.race([load, deadline]).finally(() =>
        clearTimeout(timer)
    );
    const forget = () => {
        locomotion = undefined;
    };
    void locomotion.then(
        () => setTimeout(forget, KEEP_MOTION_MS),
        () => {
            request.abort();
            forget();
        }
    );
    return locomotion;
}

async function readMotion(
    set: MotionSet,
    fetchFile: Fetch
): Promise<LobbyClips> {
    const file = async (url: string) => {
        const response = await fetchFile(url);
        if (!response.ok) throw new Error(`MOTION_HTTP_${response.status}`);
        return response;
    };
    if (set === "emotes") return (await file(LOBBY_MOTION_FILES.emotes)).json();
    const [{ decodeCC0LocomotionPack }, native, ...packs] = await Promise.all([
        import("@features/lobby/cc0LocomotionPack"),
        file(LOBBY_MOTION_FILES.native).then((r) => r.json()),
        ...LOBBY_MOTION_FILES.packs.map((url) =>
            file(url).then((r) => r.arrayBuffer())
        ),
    ]);
    const packed: LobbyClips = {};
    const start = performance.now();
    for (const bytes of packs) {
        // On slower phones let Home paint between the core and air packs.
        if (performance.now() - start >= 4)
            await new Promise((resume) => setTimeout(resume, 0));
        Object.assign(packed, decodeCC0LocomotionPack(bytes).clips);
    }
    return kitLocomotion(packed, native);
}

/**
 * The lobby's own animations for a game (docs/games/avatar-kit.md). A game
 * carries no copy of Oncyber's clips: it asks, and the page hands them over.
 *
 *   game -> page  `motion`  `{ set: "locomotion" | "emotes", nonce }`
 *   page -> game  `motion`  `{ set, nonce, clips }`: the clips by name, or
 *                           null when the set could not be loaded
 *
 * Keep each requested set for the visit, including any warmed locomotion.
 */
export function useGameMotion(options: {
    game: string;
    /** Vouches that a message came from the game's frame. */
    fromGame(event: MessageEvent): boolean;
    /** GamePage's way out to the game, by kind. */
    post(kind: string, data?: object): void;
    /** For tests: how a file of the site is fetched. */
    fetchFile?: Fetch;
}) {
    const latest = useRef(options);
    latest.current = options;
    const { game } = options;
    useEffect(() => {
        const loaded = new Map<MotionSet, Promise<LobbyClips | null>>();
        let disposed = false;
        const receive = (event: MessageEvent) => {
            if (!latest.current.fromGame(event)) return;
            const kind = readGameMessage(event.data?.type, game)?.kind;
            if (kind !== MOTION_KIND) return;
            const { set, nonce } = event.data;
            if (typeof nonce !== "number") return;
            const answer = (clips: LobbyClips | null) =>
                !disposed &&
                latest.current.post(MOTION_KIND, { set, nonce, clips });
            if (!MOTION_SETS.includes(set)) return void answer(null);
            let pending = loaded.get(set);
            if (!pending) {
                pending = loadLobbyMotion(set, latest.current.fetchFile).catch(
                    () => {
                        // A failed load may be asked for again.
                        loaded.delete(set);
                        return null;
                    }
                );
                loaded.set(set, pending);
            }
            void pending.then(answer);
        };
        window.addEventListener("message", receive);
        return () => {
            disposed = true;
            window.removeEventListener("message", receive);
        };
    }, [game]);
}
