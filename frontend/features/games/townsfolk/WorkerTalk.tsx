import { useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { ExperienceIcon } from "@features/content-host/ExperienceShell";
import type { ConversationSocial } from "@features/lobby/LobbyChat";
import type { LobbyMessage } from "@features/lobby/LobbyConnection";
import { SPEECH_SHOW_MS } from "@features/lobby/speechBubbles";
import { lobbyTokens as lobby } from "@styles/tokens";
import { GameControl, GameGlass } from "../interface/gameControls";
import { gameChrome } from "../interface/gameChrome";
import { readGameMessage } from "../contract/gameContract";
import { soundStore } from "../contract/gameAudio";
import {
    PARK,
    parkLine,
    parkWorker,
    observation,
    type ParkTurn,
} from "./parkCast";
import { addressesWorker, type Worker } from "./address";
import { localReply } from "./localReply";
import { listenOnce, recognizer, sayLine } from "./speech";
import { WorkerSpeech, phrases, type Answer } from "./WorkerSpeech";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Host = {
    active: boolean;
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
    showChat(): void;
    chatOpen: boolean;
};

type Turn = ParkTurn & { person: Worker; id: string; sentAt: number };

/** The frame offers a person, never a transcript. Only a local send or
 * a mic tap on the page can begin a turn. A DM stays in this visit. */
export function useWorkerTalk(props: Host) {
    const host = useRef(props);
    host.current = props;
    // Rejoining the same park can replace the transport id several times.
    // Only leaving this visit or changing accounts should reset the composer.
    const visit = useMemo(() => ({}), [props.active, props.account]);
    const [inWorld, setInWorld] = useState(false);
    const bubble = useRef(false);
    const [worker, setWorker] = useState<Worker>();
    const [phase, setPhase] = useState<Phase>("idle");
    const [notice, setNotice] = useState("");
    const [answer, setAnswer] = useState<Answer>();
    const [recipient, setRecipient] = useState<string>();
    const [request, setRequest] = useState<{ id: string; nonce: number }>();
    const [history, setHistory] = useState<Turn[]>([]);
    const current = useRef<Worker>();
    const mode = useRef<Phase>("idle");
    const generation = useRef(0);
    const sequence = useRef(0);
    const box = useRef<HTMLDivElement | null>(null);
    const position = useRef({ x: 0.5, y: 0.25, scale: 140 });
    const focused = useRef(false);
    const [facing, setFacing] = useState(false);
    const activity = useRef("");
    const cancel = useRef<() => void>();
    const hide = useRef<ReturnType<typeof setTimeout>>();
    const [recording, setRecording] = useState(false);
    const Engine = props.active && recognizer();

    function place() {
        const el = box.current;
        if (!el) return;
        const { x, y, scale } = position.current;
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
    function acting(next: Phase, beat = false, visible = bubble.current) {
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
        current.current = undefined;
        setWorker(undefined);
        setRequest(undefined);
    }
    function open(person: Worker) {
        if (host.current.blocked || document.hidden) return;
        document.exitPointerLock?.();
        host.current.showChat();
        setRequest({ id: person.id, nonce: ++sequence.current });
    }
    function type() {
        if (!current.current || !focused.current) return;
        open(current.current);
    }
    useEffect(() => {
        if (!props.active) return;
        const receive = (event: MessageEvent) => {
            if (
                !host.current.fromGame(event) ||
                readGameMessage(event.data?.type, PARK)?.kind !==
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
            } = event.data;
            const person = parkWorker(cast);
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
                typeof cue === "string" && observation(cue) ? cue : "";
            position.current = {
                x,
                y,
                scale: Number.isFinite(pixelsPerMetre) ? pixelsPerMetre : 140,
            };
            place();
            if (open === true) type();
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
        const unsubscribe = soundStore().subscribe(sound);
        window.addEventListener("message", receive);
        window.addEventListener("resize", place);
        document.addEventListener("visibilitychange", background);
        return () => {
            unsubscribe();
            window.removeEventListener("message", receive);
            window.removeEventListener("resize", place);
            document.removeEventListener("visibilitychange", background);
            leave();
            setHistory([]);
            setRecipient(undefined);
        };
    }, [props.active, props.account]);

    const chatting = !!worker && props.chatOpen && recipient === worker.id;
    useEffect(() => {
        if (!worker) return;
        if (props.blocked || (props.roomMic && recording)) {
            stop();
            return;
        }
        if (
            !recording &&
            (mode.current === "idle" || mode.current === "listening")
        )
            acting(chatting ? "listening" : "idle");
    }, [props.blocked, props.roomMic, recording, worker, chatting, phase]);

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
            !text ||
            host.current.blocked ||
            document.hidden ||
            mode.current === "thinking"
        )
            return false;
        stop();
        const id = generation.current;
        const turns: ParkTurn[] = history
            .filter((t) => t.person === person)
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
        let line: string | undefined;
        if (host.current.account) {
            try {
                const api = (await import("@api/townsfolk/_api")).default;
                if (id !== generation.current) return;
                const reply = await api
                    .opts({ timeout: 16500, signal: abort.signal })
                    .say({ cast: person.cast, turns, activity: seen });
                if (reply?.text && !reply.written) {
                    line = reply.text;
                }
            } catch {
                /* A visitor can still talk to this worker offline. */
            }
        }
        if (id !== generation.current) return;
        if (!line) line = await localReply(person, turns, seen, abort.signal);
        if (id !== generation.current) return;
        const text = line || parkLine(person, turns, seen);
        const lang = /^Moin, ich/.test(text)
            ? "de"
            : voice
            ? navigator.language
            : "en";
        const start = setTimeout(() => {
            if (id !== generation.current) return;
            append(person, "townsperson", text);
            setAnswer({ person, text, at: Date.now() });
            acting("speaking", true, true);
            const setting = soundStore().get();
            cancel.current = sayLine(
                text,
                lang,
                person.pitch,
                person.rate,
                setting.muted ? 0 : setting.volume,
                () => acting("speaking", true),
                () => {
                    if (id === generation.current) acting("idle");
                }
            );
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
        if (!focused.current) return;
        if (host.current.roomMic) {
            type();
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
                    if (startTurn(text, true)) open(person);
                } else setNotice(text);
            },
            (message) => {
                if (id !== generation.current) return;
                setRecording(false);
                setNotice(message);
                type();
            }
        );
    }

    const base = props.conversation;
    // Empty recipient ids mean "global" to LobbyChat. Keep local messages
    // private during the initial connection and a transient reconnect.
    const self = base?.sessionId || "local:park";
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
                  if (to?.startsWith("townsfolk:luna-"))
                      return to === current.current?.id && startTurn(text);
                  // A direct salutation in global chat opens a private thread.
                  // No matching of other players' speech or ambient group chat.
                  const person = current.current;
                  if (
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
    const microphone = Engine && !busy && (
        <Round
            aria-label={
                recording ? "Stop listening" : "Speak to " + worker?.name
            }
            title={recording ? "Stop listening" : "Speak to " + worker?.name}
            onClick={listen}
            aria-pressed={recording}
        >
            <ExperienceIcon name={recording ? "square" : "mic"} size={17} />
        </Round>
    );
    return {
        social,
        directRequest: request,
        onDirectChange: setRecipient,
        notice:
            available && hint ? (
                <div role="status" className="native-chat-notice">
                    {hint}
                </div>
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
                                <Hotspot>
                                    <button
                                        type="button"
                                        aria-keyshortcuts="T"
                                        aria-label={"Talk to " + worker.name}
                                        title={
                                            "Talk to " + worker.name + " (T)"
                                        }
                                        onClick={type}
                                        disabled={!facing || busy}
                                    />
                                    {(facing || recording) && microphone}
                                </Hotspot>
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
                                    {microphone}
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
const Round = styled(GameControl)`
    padding: 0;
    width: ${lobby.control.size}px;
    flex-shrink: 0;
    @media (max-width: 680px) {
        width: ${lobby.control.touchSize}px;
    }
`;

// The avatar name doubles as the talk button. Keep a continuous hover
// area to the mic and expose it directly on touch and while listening.
const Hotspot = styled.div`
    position: absolute;
    transform: translate(
        calc(var(--anchor-x) - 50%),
        calc(var(--anchor-y) - 50%)
    );
    pointer-events: auto;
    font-size: var(--tag-em);
    > button:first-child {
        display: block;
        cursor: pointer;
        border: 0;
        border-radius: ${gameChrome.radius.pill}px;
        background: none;
        width: max(54px, 5.5em);
        height: max(32px, 2em);
        font: inherit;
        &:focus-visible {
            outline: 2px solid ${gameChrome.color.lineStrong};
        }
    }
    > ${Round} {
        position: absolute;
        left: 100%;
        top: 50%;
        transform: translateY(-50%);
        width: 32px;
        height: 32px;
        min-height: 0;
    }
    @media (hover: hover) and (pointer: fine) {
        &:not(:hover):not(:focus-within) > ${Round}[aria-pressed="false"] {
            visibility: hidden;
        }
    }
    @media (pointer: coarse) {
        > button:first-child {
            height: 44px;
        }
        > ${Round} {
            width: 44px;
            height: 44px;
        }
    }
`;
