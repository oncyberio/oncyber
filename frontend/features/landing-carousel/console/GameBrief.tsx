import {
    useEffect,
    useLayoutEffect,
    useReducer,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useKeyboardLift } from "@utils/browser/keyboardLift";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import { starter } from "@features/world-builder/plan";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import type { Outfit } from "./AvatarLooks";
import { moveToGlass, type BriefCamera } from "./briefCamera";
import {
    choices,
    initialBrief,
    lastQuestion,
    questions,
    spanishCommand,
    transition,
    title,
    type GameBrief as Brief,
} from "./briefMachine";
import { Conversation, Picture } from "./BriefStyles";
import GamePrompt from "./GamePrompt";
// The walk ships with Create, leaving the first visit to Home as light as its idle.
import stride from "./walk.json";

const BriefWorld = dynamic(() => import("./BriefWorld"), { ssr: false });
const emptyGrid = starter("empty");

function Scene({
    state,
    outfit,
    camera,
}: {
    state: Brief;
    outfit?: Outfit;
    camera?: BriefCamera;
}) {
    const { t } = useCyberTranslation();
    const { answers } = state;
    const [game, place, players, controls] = answers;
    const group = players === "With friends" || players === "Shared world";
    return (
        <Picture>
            <BriefWorld
                plan={answers.length ? state.plan : emptyGrid}
                outfit={outfit}
                camera={camera}
                settled={state.phase === "asking" || state.phase === "done"}
            />
            {game && (
                <div className="caption">
                    <strong>
                        {title(state) ||
                            (choices[0].includes(game) ? t(game) : game)}
                    </strong>
                    {place && (
                        <span>
                            <Icon name="pin" />
                            {choices[1].includes(place) ? t(place) : place}
                        </span>
                    )}
                </div>
            )}
            <div className="bindings">
                {players && (
                    <span>
                        <Icon name={group ? "people" : "user"} />
                        {choices[2].includes(players) ? t(players) : players}
                    </span>
                )}
                {controls && (
                    <span>
                        <Icon name="game" />
                        {controls}
                    </span>
                )}
            </div>
        </Picture>
    );
}

export default function GameBrief({
    active,
    outfit,
    camera,
    portrait,
    onMessage,
    onDark,
}: {
    active: boolean;
    outfit?: Outfit;
    camera?: BriefCamera;
    portrait?: string;
    onMessage(message: string): void;
    onDark(): void;
}) {
    const { t, i18n } = useCyberTranslation();
    const [state, dispatch] = useReducer(transition, initialBrief);
    const [existing, setExisting] = useState(false);
    const [devices, setDevices] = useState(["Desktop", "Controller"]);
    const content = useRef<HTMLDivElement>(null);
    useKeyboardLift();

    // Keep the portal target stable. The first grid draw and the selected
    // avatar can finish offscreen while Create is open, before the click.
    const [screen] = useState(() => document.createElement("div"));
    const [warm, setWarm] = useState(false);
    useEffect(() => {
        const { connection } = navigator as Navigator & {
            connection?: { saveData?: boolean; effectiveType?: string };
        };
        if (
            !window.WebGL2RenderingContext ||
            !connectionAllowsPrefetch(connection)
        )
            return;
        if (!window.requestIdleCallback) return setWarm(true);
        const id = window.requestIdleCallback(() => setWarm(true), {
            timeout: 600,
        });
        return () => window.cancelIdleCallback(id);
    }, []);
    useLayoutEffect(() => {
        if (!active) {
            dispatch({ type: "exit" });
            setExisting(false);
            setDevices(["Desktop", "Controller"]);
            return;
        }
        dispatch({ type: "start", reduced: !camera });
        if (!camera) return;
        camera.screen.current.appendChild(screen);
        camera.stride = stride;
        const stop = moveToGlass(camera, (elapsed) => {
            if (camera.choices.current) onDark();
            dispatch({ type: "tick", elapsed });
        });
        return () => {
            stop();
            screen.remove();
        };
    }, [active, camera, screen, onDark]);

    const { phase, answers, edits, editing, error } = state;
    const step = answers.length;
    const review = phase === "done" && !editing;
    const question = review
        ? "Your game brief"
        : editing
        ? "Edit the scene"
        : questions[step];
    useLayoutEffect(() => {
        const first =
            content.current?.querySelector<HTMLButtonElement>(
                ".options button"
            );
        if (
            !first ||
            document.querySelector('dialog[open], [aria-modal="true"]')
        )
            return;
        // Leave an open panel or a visitor who tabbed away during the walk alone.
        if (
            !step &&
            document.activeElement !== document.body &&
            !content.current.contains(document.activeElement)
        )
            return;
        first.focus({ preventScroll: true });
    }, [phase, step, editing]);

    function submit(value: string, suggested = false) {
        if (editing) {
            const command =
                suggested || i18n !== "es" ? value : spanishCommand(value);
            dispatch({
                type: "edit",
                command,
                request: suggested ? t(value) : value,
            });
        } else {
            dispatch({
                type: "answer",
                value: suggested && step === lastQuestion ? "" : value,
            });
        }
    }
    const visible = phase === "asking" || phase === "done";
    const conversation = (active || warm) && (
        <Conversation
            style={active ? undefined : { display: "none" }}
            data-machine={active ? "game-brief" : undefined}
            data-state={phase}
            data-command={editing || undefined}
            aria-label={t("Game brief")}
        >
            {visible && active && (
                <div className="dialogue" ref={content}>
                    <div className="progress">
                        {step > 0 && !editing && !edits.length && (
                            <button
                                type="button"
                                className="plain previous"
                                aria-label={t("Previous question")}
                                onClick={() => {
                                    dispatch({ type: "previous" });
                                }}
                            >
                                <Icon name="back" />
                            </button>
                        )}
                        <span className="label">{t("Game brief")}</span>
                        {!review && !editing && (
                            <span className="counter">
                                {step + 1} / {questions.length}
                            </span>
                        )}

                        {!step ? (
                            <div
                                className="starting"
                                role="group"
                                aria-label={t("Starting point")}
                            >
                                {["Start fresh", "Existing game"].map(
                                    (label, index) => (
                                        <button
                                            type="button"
                                            key={label}
                                            className="plain"
                                            aria-pressed={existing === !!index}
                                            onClick={() => setExisting(!!index)}
                                        >
                                            {t(label)}
                                        </button>
                                    )
                                )}
                            </div>
                        ) : (
                            <span>
                                {t(existing ? "Existing game" : "Start fresh")}
                            </span>
                        )}
                    </div>
                    {step > 0 && <History state={state} portrait={portrait} />}
                    <div
                        className="current"
                        aria-live="polite"
                        aria-atomic="true"
                    >
                        <div className="question">
                            <h2 id="brief-question" key={question}>
                                {t(question)}
                            </h2>
                        </div>
                        {review ? (
                            <>
                                <p>
                                    {t(
                                        "Copy a prompt for your coding agent or keep editing this scene here."
                                    )}
                                </p>
                                <GamePrompt
                                    state={state}
                                    existing={existing}
                                    onMessage={onMessage}
                                    onContinue={() =>
                                        dispatch({ type: "continue" })
                                    }
                                />
                            </>
                        ) : (
                            <>
                                {editing && (
                                    <p>
                                        {t(
                                            "Use scene commands to add objects, change colors or set the time of day."
                                        )}
                                    </p>
                                )}
                                <Replies
                                    devices={devices}
                                    setDevices={setDevices}
                                    state={state}
                                    submit={submit}
                                    onMessage={onMessage}
                                />
                                {error && <p role="alert">{t(error)}</p>}
                            </>
                        )}
                    </div>
                    {!review && <Answer state={state} submit={submit} />}
                    {editing && (
                        <div className="prompt-links">
                            <button
                                className="plain"
                                type="button"
                                onClick={() => {
                                    dispatch({ type: "review" });
                                }}
                            >
                                <Icon name="back" />
                                {t("Your game brief")}
                            </button>
                            {edits.length > 0 && (
                                <button
                                    className="plain"
                                    type="button"
                                    onClick={() => dispatch({ type: "undo" })}
                                >
                                    {t("Undo")}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </Conversation>
    );
    return (
        <>
            {(camera || warm) &&
                createPortal(
                    <Scene state={state} outfit={outfit} camera={camera} />,
                    screen
                )}
            {conversation}
        </>
    );
}

function History({ state, portrait }: { state: Brief; portrait?: string }) {
    const { t } = useCyberTranslation();
    const history = useRef<HTMLDivElement>(null);
    const { answers, edits } = state;
    useLayoutEffect(() => {
        history.current.scrollTop = history.current.scrollHeight;
    }, [answers, edits, state.editing, state.error]);
    function line(value: string, edit = false) {
        return (
            <div className="chat-message">
                {portrait && (
                    <img className="chat-avatar" src={portrait} alt="" />
                )}
                <bdi className="chat-text">{value}</bdi>
                {edit && <Icon name="check" />}
            </div>
        );
    }
    return (
        <div
            ref={history}
            className="chat-log"
            role="log"
            tabIndex={0}
            aria-label={t("Your answers")}
        >
            {answers.map((value, index) => (
                <div key={index}>
                    <p className="chat-line">{t(questions[index])}</p>
                    {line(
                        !value
                            ? t("Skipped")
                            : choices[index].includes(value)
                            ? t(value)
                            : value
                    )}
                </div>
            ))}
            {edits.map(({ request }, index) => (
                <div key={index}>{line(request, true)}</div>
            ))}
        </div>
    );
}

type ReplyProps = {
    state: Brief;
    submit: (value: string, suggested?: boolean) => void;
};

function Replies({
    state,
    submit,
    devices,
    setDevices,
    onMessage,
}: ReplyProps & {
    devices: string[];
    setDevices(devices: string[]): void;
    onMessage(message: string): void;
}) {
    const { t, i18n } = useCyberTranslation();
    const { editing, answers } = state;
    const picking = answers.length === 3;
    const suggestions = editing
        ? [
              state.plan.time === "night" ? "Make it sunset" : "Make it night",
              "Add a pond",
              state.plan.theme === "empty"
                  ? "Add a tree"
                  : "Line the path with lamps",
          ]
        : choices[answers.length];
    function toggleDevice(device: string) {
        if (!devices.includes(device)) setDevices([...devices, device]);
        else if (devices.length > 1)
            setDevices(devices.filter((d) => d !== device));
        else onMessage(t("Choose at least one control."));
    }

    function confirm() {
        submit(
            new Intl.ListFormat(i18n).format(devices.map((device) => t(device)))
        );
    }
    return (
        <div className="options" role="group" aria-labelledby="brief-question">
            {suggestions.map((label, index) => {
                const selected = picking && devices.includes(label);
                return (
                    <ActionButton
                        key={editing ? index : label}
                        $shape="pill"
                        aria-pressed={picking ? selected : undefined}
                        $variant={selected ? "white" : "outline"}
                        onClick={() =>
                            picking ? toggleDevice(label) : submit(label, true)
                        }
                    >
                        {selected && <Icon name="check" />}
                        {t(label)}
                    </ActionButton>
                );
            })}
            {picking && (
                <ActionButton $shape="pill" onClick={confirm}>
                    {t("Next")}
                    <Icon name="forward" />
                </ActionButton>
            )}
        </div>
    );
}

function Answer({ state, submit }: ReplyProps) {
    const { t } = useCyberTranslation();
    const [draft, setDraft] = useState("");
    const step = state.answers.length;
    const { editing, edits, error } = state;
    useLayoutEffect(() => {
        if (!error) setDraft("");
    }, [step, edits, error]);
    return (
        <form
            className="chat-composer"
            onSubmit={(event) => {
                event.preventDefault();
                if (draft.trim()) submit(draft.trim());
            }}
        >
            <div className="chat-input-bar">
                <input
                    value={draft}
                    autoComplete="off"
                    enterKeyHint="send"
                    aria-labelledby="brief-question"
                    maxLength={step === lastQuestion ? 48 : 200}
                    placeholder={t(
                        editing
                            ? "Enter a scene command…"
                            : step === lastQuestion
                            ? "Game name…"
                            : "Type your own answer…"
                    )}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (
                            event.key === "Enter" &&
                            (event.nativeEvent.isComposing || event.repeat)
                        )
                            event.preventDefault();
                    }}
                />
            </div>
            <ActionButton
                $variant="white"
                $shape="pill"
                type="submit"
                disabled={!draft.trim()}
                aria-label={t("Send")}
            >
                <Icon name="up" />
            </ActionButton>
        </form>
    );
}
