import { useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import type { ConversationSocial } from "@features/lobby/LobbyChat";
import type { LobbyMessage } from "@features/lobby/LobbyConnection";
import { SPEECH_SHOW_MS } from "@features/lobby/speechBubbles";
import { GameControl, GameGlass } from "../interface/gameControls";
import { gameChrome } from "../interface/gameChrome";
import { readGameMessage } from "../contract/gameContract";
import { soundStore } from "../contract/gameAudio";
import type { GameFrame } from "../publish/gameRelease";
import { npcLine, npcVoice, npcWorker } from "./npcCast";
import {
    PARK,
    parkLine,
    parkWorker,
    observation,
    type ParkTurn,
} from "./parkCast";
import { addressesWorker, type Worker } from "./address";
import { guideAnswer, repeats, stopOf } from "./guide";
import { gestureCue, type Gesture, type GestureCue } from "./gestures";
import { localReply } from "./localReply";
import { listenOnce, readLine, recognizer, sayLine } from "./speech";
import { WorkerSpeech, phrases, type Answer } from "./WorkerSpeech";
import { tourLines } from "./parkTour";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Host = {
    active: boolean;
    gameId?: string;
    npcCast?: GameFrame["npcCast"];
    blocked: boolean;
    counterRef?: (node: HTMLDivElement | null) => void;
    fromGame(event: MessageEvent): boolean;
    post(kind: string, data: object): void;
    account?: string;
    name?: string;
    avatar?: string;
    speaking(value: boolean): void;
    roomMic: boolean;
    conversation: ConversationSocial;
    showChat?(): void;
    chatOpen: boolean;
};

type Turn = ParkTurn & { person: Worker; id: string; sentAt: number };

/** The frame offers a person, never a transcript. Only a local send or
 * a mic tap on the page can begin a turn. A DM stays in this visit. */
export function useWorkerTalk(props: Host) {
    const host = useRef(props);
    host.current = props;
    const { gameId = PARK, npcCast } = props;
    // Keep the composer across room reconnects, never across games, accounts
    // or revisions (even when two revisions share the same build).
    const visit = useMemo(
        () => ({}),
        [props.active, props.account, gameId, npcCast?.revision]
    );
    // Hide old rows and offers on the very first render of a new visit,
    // before the previous visit's effect has had a chance to clean up.
    const owner = useRef(visit);
    const sameVisit = owner.current === visit;
    const [inWorld, setInWorld] = useState(false);
    const bubble = useRef(false);
    const [nearby, setWorker] = useState<Worker>();
    const worker = sameVisit ? nearby : undefined;
    const [phase, setPhase] = useState<Phase>("idle");
    const [notice, setNotice] = useState("");
    const [answer, setAnswer] = useState<Answer>();
    const [recipient, setRecipient] = useState<string>();
    const [request, setRequest] = useState<{ id: string; nonce: number }>();
    const [rows, setHistory] = useState<Turn[]>([]);
    const history = sameVisit ? rows : [];
    const current = useRef<Worker>();
    const mode = useRef<Phase>("idle");
    const generation = useRef(0);
    const sequence = useRef(0);
    const box = useRef<HTMLDivElement | null>(null);
    const position = useRef({ x: 0.5, y: 0.25, scale: 140, width: 5.5 });
    const focused = useRef(false);
    const [facing, setFacing] = useState(false);
    const activity = useRef("");
    // The tour stop the guide last spoke at, so a repeated offer of the
    // same stop does not start the lines again.
    const toured = useRef("");
    const cancel = useRef<() => void>();
    const hide = useRef<ReturnType<typeof setTimeout>>();
    const [recording, setRecording] = useState(false);
    const Engine =
        props.active &&
        (!npcCast || (worker && npcVoice(npcCast.npcs, worker.cast))) &&
        recognizer();

    function place() {
        const el = box.current;
        if (!el) return;
        const { x, y, scale, width } = position.current;
        el.style.setProperty("--talk-width", width + "em");
        // The label itself lives in the game's glyph batch. Only move the
        // accessible hit target here. No React updates on camera motion.
        el.style.setProperty(
            "--tag-em",
            Math.min(17, Math.max(9, scale * 0.081)) + "px"
        );
        el.style.setProperty("--anchor-x", x * window.innerWidth + "px");
        const top = y * window.innerHeight;
        el.style.setProperty("--anchor-y", top + "px");
        // When the name is against the top edge, place the offer below it.
        if (host.current.counterRef)
            el.style.setProperty(
                "--counter-y",
                (top < 134 ? Math.max(top + 36, 76) : top - 124) + "px"
            );
    }
    function acting(
        next: Phase,
        beat = false,
        visible = bubble.current,
        cue: GestureCue = {}
    ) {
        const cast = current.current?.cast;
        if (!cast) return;
        if (next === mode.current && !beat && visible === bubble.current)
            return;
        bubble.current = visible;
        host.current.post("character-cue", {
            cast,
            phase: next,
            beat,
            bubble: visible,
            // What the worker does with their body on this line or page.
            ...(next === "speaking" ? cue : {}),
        });
        if (next === mode.current) return;
        mode.current = next;
        host.current.speaking(
            next === "speaking" || next === "thinking" || next === "listening"
        );
        setPhase(next);
    }
    function stop() {
        ++generation.current;
        cancel.current?.();
        cancel.current = undefined;
        clearTimeout(hide.current);
        setRecording(false);
        setNotice("");
        setAnswer(undefined);
        acting("idle", false, false);
    }
    function leave() {
        stop();
        toured.current = "";
        current.current = undefined;
        setWorker(undefined);
        setRequest(undefined);
    }
    // The guide's lines at a tour stop: one bubble each, a beat to the
    // game as each appears, and idle again once the last has gone.
    function guide(person: Worker, lines: readonly string[]) {
        if (
            host.current.blocked ||
            document.hidden ||
            mode.current === "thinking" ||
            mode.current === "listening"
        )
            return false;
        stop();
        const id = generation.current;
        setAnswer({ person, text: lines.join(" "), lines, at: Date.now() });
        const said = (line: string) => gestureCue(line, undefined, stopOf);
        acting("speaking", true, true, said(lines[0]));
        const beats = lines.slice(1).map((line, page) =>
            setTimeout(() => {
                if (id === generation.current)
                    acting("speaking", true, bubble.current, said(line));
            }, (page + 1) * SPEECH_SHOW_MS)
        );
        cancel.current = () => beats.forEach(clearTimeout);
        hide.current = setTimeout(() => {
            if (id !== generation.current) return;
            setAnswer(undefined);
            acting("idle", false, false);
        }, lines.length * SPEECH_SHOW_MS);
        return true;
    }
    function open(person: Worker) {
        if (host.current.blocked || document.hidden) return;
        document.exitPointerLock?.();
        host.current.showChat?.();
        setRequest({ id: person.id, nonce: ++sequence.current });
    }
    function type() {
        if (!current.current || !focused.current) return;
        open(current.current);
    }
    useEffect(() => {
        owner.current = visit;
        if (!props.active || (!npcCast && gameId !== PARK)) return;
        const resolve = (cast: unknown) => {
            if (typeof cast !== "string") return;
            // Keep the same actor as the frame updates its screen position.
            if (current.current?.cast === cast) return current.current;
            return npcCast ? npcWorker(npcCast.npcs, cast) : parkWorker(cast);
        };
        const receive = (event: MessageEvent) => {
            if (
                !host.current.fromGame(event) ||
                readGameMessage(event.data?.type, gameId)?.kind !==
                    "character-near"
            )
                return;
            const {
                cast,
                x,
                y,
                open,
                facing,
                activity: cue,
                pixelsPerMetre,
                inWorldTag,
                talkWidth,
            } = event.data;
            const person = resolve(cast);
            if (
                !person ||
                !Number.isFinite(x) ||
                !Number.isFinite(y) ||
                x < 0 ||
                x > 1 ||
                y < 0 ||
                y > 1
            ) {
                if (current.current) leave();
                return;
            }
            if (current.current !== person) {
                if (current.current) leave();
                current.current = person;
                setInWorld(inWorldTag === true);
                setWorker(person);
            }
            const attentive = facing !== false;
            if (focused.current !== attentive) {
                focused.current = attentive;
                setFacing(attentive);
            }
            activity.current =
                !npcCast && typeof cue === "string" && observation(cue)
                    ? cue
                    : "";
            position.current = {
                x,
                y,
                scale: Number.isFinite(pixelsPerMetre) ? pixelsPerMetre : 140,
                width: Number.isFinite(talkWidth)
                    ? Math.max(4, Math.min(14, talkWidth))
                    : 5.5,
            };
            place();
            const lines = npcCast ? null : tourLines(person.cast, cue);
            const stopAt = lines ? (cue as string) : "";
            if (stopAt !== toured.current) {
                const was = toured.current;
                toured.current = stopAt;
                if (lines) {
                    // Mid-conversation the tour waits its turn: the game
                    // carries on when no cue comes back.
                    if (!guide(person, lines)) toured.current = "";
                } else if (was) stop();
            }
            // A frame must not switch the recipient under a typing visitor.
            if (open === true && (!npcCast || !host.current.chatOpen)) type();
        };
        const background = () => {
            if (document.hidden) stop();
        };
        const sound = () => {
            const setting = soundStore().get();
            if (
                (setting.muted || !setting.volume) &&
                mode.current === "speaking"
            ) {
                cancel.current?.();
                acting("idle");
            }
        };
        const unsubscribe = npcCast && soundStore().subscribe(sound);
        window.addEventListener("message", receive);
        window.addEventListener("resize", place);
        document.addEventListener("visibilitychange", background);
        return () => {
            unsubscribe?.();
            window.removeEventListener("message", receive);
            window.removeEventListener("resize", place);
            document.removeEventListener("visibilitychange", background);
            leave();
            setHistory([]);
            setRecipient(undefined);
        };
    }, [visit]);

    const chatting = !!worker && props.chatOpen && recipient === worker.id;
    // A creator frame controls the label position. Keep Speak at a fixed
    // place inside the private thread, never on a moving frame target.
    const threadOnly = !!npcCast;
    const micBlocked = props.roomMic || (threadOnly && (!chatting || !facing));
    useEffect(() => {
        if (!worker) return;
        if (props.blocked || (micBlocked && recording)) {
            stop();
            return;
        }
        if (
            !recording &&
            (mode.current === "idle" || mode.current === "listening")
        )
            acting(chatting ? "listening" : "idle");
    }, [props.blocked, micBlocked, recording, worker, chatting, phase]);

    function append(person: Worker, from: ParkTurn["from"], text: string) {
        const turn = {
            person,
            from,
            text,
            sentAt: Date.now(),
            id: person.id + ":" + ++sequence.current,
        };
        setHistory((rows) => [...rows.slice(-119), turn]);
    }
    function startTurn(raw: string, voice = false) {
        const person = current.current;
        const text = raw.trim().slice(0, 500);
        if (
            !person ||
            owner.current !== visit ||
            !text ||
            host.current.blocked ||
            document.hidden ||
            mode.current === "thinking"
        )
            return false;
        stop();
        const id = generation.current;
        const turns: ParkTurn[] = history
            .filter((t) => t.person.cast === person.cast)
            .slice(-14)
            .map(({ from, text }) => ({ from, text }));
        turns.push({ from: "visitor", text });
        append(person, "visitor", text);
        acting("thinking");
        void reply(person, turns, id, voice, activity.current);
        return true;
    }
    async function reply(
        person: Worker,
        turns: ParkTurn[],
        id: number,
        voice: boolean,
        seen: string
    ) {
        const abort = new AbortController();
        cancel.current = () => abort.abort();
        // A signed-in visitor talks with the model on every turn. It is given
        // the guide's answer (utils/townsfolk/server.ts), so directions stay
        // right and fixed lines don't break the conversation in two. Guests,
        // or a visit with no model, hear the guide itself.
        let line: string | undefined;
        let given: Gesture | undefined,
            modelLine = "";
        if (host.current.account) {
            try {
                const api = (await import("@api/townsfolk/_api")).default;
                if (id !== generation.current) return;
                const reply = await api
                    .opts({ timeout: 16500, signal: abort.signal })
                    .say({
                        cast: person.cast,
                        turns,
                        ...(npcCast
                            ? { gameId, revision: npcCast.revision }
                            : { activity: seen }),
                    });
                if (reply?.text && !reply.written) {
                    line = reply.text;
                    given = "gesture" in reply ? reply.gesture : undefined;
                    modelLine = reply.text;
                }
            } catch {
                /* A visitor can still talk to this worker offline. */
            }
        }
        if (id !== generation.current) return;
        // The park guide and the on-device park prompt are Luna-only.
        if (!line && !npcCast) line = guideAnswer(person, turns);
        if (line && repeats(turns, line)) line = undefined;
        if (!line && !npcCast)
            line = await localReply(person, turns, seen, abort.signal);
        if (line && repeats(turns, line)) line = undefined;
        if (id !== generation.current) return;
        const text =
            line ||
            (npcCast ? npcLine(person, turns) : parkLine(person, turns, seen));
        // The model's gesture goes with the model's own line only.
        if (text !== modelLine) given = undefined;
        const start = setTimeout(() => {
            if (id !== generation.current) return;
            append(person, "townsperson", text);
            setAnswer({ person, text, at: Date.now() });
            const cue = gestureCue(
                text,
                given,
                npcCast ? () => undefined : stopOf
            );
            acting("speaking", true, true, cue);
            const beat = () => acting("speaking", true);
            const done = () => {
                if (id === generation.current) acting("idle");
            };
            // Park staff use captions and gestures, even after dictation.
            if (npcCast && voice && npcVoice(npcCast.npcs, person.cast)) {
                const setting = soundStore().get();
                cancel.current = sayLine(
                    text,
                    navigator.language,
                    setting.muted ? 0 : setting.volume,
                    beat,
                    done
                );
            } else {
                cancel.current = readLine(text, beat, done);
            }
            hide.current = setTimeout(() => {
                setAnswer(undefined);
                acting(mode.current, false, false);
            }, phrases(text).length * SPEECH_SHOW_MS);
        }, 260);
        cancel.current = () => clearTimeout(start);
    }

    function listen() {
        if (!Engine || !current.current || mode.current === "thinking") return;
        if (recording) {
            stop();
            return;
        }
        if (
            !focused.current ||
            (threadOnly && !chatting) ||
            current.current !== worker ||
            host.current.blocked ||
            document.hidden
        )
            return;
        if (host.current.roomMic) {
            if (!threadOnly) type();
            setNotice("Mute your room mic first, or type here.");
            return;
        }
        stop();
        setRecording(true);
        acting("listening");
        const id = generation.current;
        cancel.current = listenOnce(
            Engine,
            (text, final) => {
                if (id !== generation.current) return;
                if (final) {
                    const person = current.current;
                    if (startTurn(text, true) && !threadOnly) open(person);
                } else setNotice(text);
            },
            (message) => {
                if (id !== generation.current) return;
                setRecording(false);
                setNotice(message);
                if (!threadOnly) type();
            }
        );
    }

    const base = props.conversation;
    // Empty recipient ids mean "global" to LobbyChat. Keep local messages
    // private during the initial connection and a transient reconnect.
    const self = base?.sessionId || (npcCast ? "local:npc" : "local:park");
    const messages: LobbyMessage[] = history.map(
        ({ from, text, person, sentAt, id }) => {
            const own = from === "visitor";
            return {
                id,
                text,
                sentAt,
                name: own ? props.name || "You" : person.name,
                avatar: own ? props.avatar : person.avatar,
                sessionId: own ? self : person.id,
                recipientId: own ? person.id : self,
            };
        }
    );
    const social: ConversationSocial = !props.active
        ? base
        : {
              ...base,
              visit,
              sessionId: self,
              players: worker
                  ? [
                        ...base.players,
                        {
                            id: worker.id,
                            localOnly: true,
                            name: worker.name,
                            avatar: worker.avatar,
                        },
                    ]
                  : base.players,
              messages: messages.length
                  ? [...base.messages, ...messages].sort(
                        (a, b) => a.sentAt - b.sentAt
                    )
                  : base.messages,
              sendMessage(text, to) {
                  // Never fall through to the room, even for a stale DM.
                  if (to?.startsWith("townsfolk:"))
                      return to === current.current?.id && startTurn(text);
                  // Only park attendants support greetings in Global. A
                  // creator's choice of name can never capture public chat.
                  const person = current.current;
                  if (
                      !npcCast &&
                      !to &&
                      person &&
                      focused.current &&
                      addressesWorker(text, person, base.players)
                  ) {
                      if (!startTurn(text)) return false;
                      open(person);
                      return true;
                  }
                  return base.sendMessage(text, to);
              },
          };
    const busy = phase === "thinking";
    const hint =
        notice ||
        (recording ? "Listening…" : busy ? worker?.name + " is thinking…" : "");
    const available = props.active && worker && !props.blocked;
    const dictation = Engine && !busy && (
        <GameControl
            aria-label={
                recording ? "Stop listening" : "Speak to " + worker?.name
            }
            title={recording ? "Stop listening" : "Speak to " + worker?.name}
            onClick={listen}
            aria-pressed={recording}
        >
            {recording ? "Stop" : "Speak"}
        </GameControl>
    );
    const threadMic =
        threadOnly && chatting && (facing || recording) && dictation;
    return {
        social,
        directRequest: sameVisit ? request : undefined,
        onDirectChange: setRecipient,
        notice:
            available && (!threadOnly || chatting) && (threadMic || hint) ? (
                <>
                    {threadMic && (
                        <div className="native-chat-notice">{threadMic}</div>
                    )}
                    {hint && (
                        <div role="status" className="native-chat-notice">
                            {hint}
                        </div>
                    )}
                </>
            ) : null,
        node: available && (
            <>
                {answer && <WorkerSpeech anchor={position} answer={answer} />}
                {(!answer || recording) &&
                    (facing || recording || chatting) && (
                        <Anchor
                            ref={(node) => {
                                box.current = node;
                                place();
                            }}
                            data-worker={worker.cast}
                        >
                            {inWorld ? (
                                <Hotspot
                                    type="button"
                                    aria-keyshortcuts="T"
                                    aria-label={"Talk to " + worker.name}
                                    onClick={type}
                                    disabled={!facing || busy}
                                />
                            ) : (
                                <Card>
                                    <Talk
                                        onClick={type}
                                        disabled={busy}
                                        aria-label={"Talk to " + worker.name}
                                    >
                                        {!chatting && !recording && (
                                            <kbd>T</kbd>
                                        )}
                                        {recording
                                            ? "Listening…"
                                            : busy
                                            ? worker.name + "…"
                                            : worker.name}
                                    </Talk>
                                    {!threadOnly && dictation}
                                </Card>
                            )}
                            {props.counterRef &&
                                worker.sellsLemonade &&
                                facing &&
                                !recording &&
                                !busy &&
                                !chatting && <Counter ref={props.counterRef} />}
                        </Anchor>
                    )}
            </>
        ),
    };
}

const Anchor = styled.div`
    position: fixed;
    z-index: 2;
    left: 0;
    top: 0;
    pointer-events: none;
`;
const Card = styled(GameGlass)`
    position: absolute;
    transform: translate(
        clamp(12px, calc(var(--anchor-x) - 50%), calc(100vw - 100% - 12px)),
        clamp(
            10px,
            calc(var(--anchor-y) - 100% - 12px),
            calc(100dvh - 100% - 12px)
        )
    );
    pointer-events: auto;
    box-sizing: border-box;
    border-radius: ${gameChrome.radius.pill}px;
    width: max-content;
    padding: 4px;
    display: flex;
    align-items: center;
    gap: 4px;
`;
const Counter = styled(Card)`
    transform: translate(
        clamp(12px, calc(var(--anchor-x) - 50%), calc(100vw - 100% - 12px)),
        min(var(--counter-y), calc(100dvh - 100% - 12px))
    );
    &:empty {
        display: none;
    }
`;
const Talk = styled(GameControl)`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    kbd {
        font: inherit;
        font-size: ${gameChrome.size.sm}px;
        border: 1px solid ${gameChrome.color.lineStrong};
        border-radius: 6px;
        padding: 1px 5px;
    }
    @media (pointer: coarse) {
        kbd {
            display: none;
        }
    }
`;
// One accessible chat action covers the entire 3D label.
const Hotspot = styled.button`
    position: absolute;
    transform: translate(
        calc(var(--anchor-x) - 50%),
        calc(var(--anchor-y) - 50%)
    );
    pointer-events: auto;
    font-size: var(--tag-em);
    cursor: pointer;
    border: 0;
    padding: 0;
    border-radius: ${gameChrome.radius.pill}px;
    background: none;
    width: max(54px, var(--talk-width, 5.5em));
    height: max(32px, 2em);
    &:focus-visible {
        outline: 2px solid ${gameChrome.color.lineStrong};
    }
    @media (pointer: coarse) {
        height: 44px;
    }
`;
