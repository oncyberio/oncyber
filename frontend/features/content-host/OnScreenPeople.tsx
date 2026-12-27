import React, { useState } from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "@features/landing-carousel/components/Icon";
import PersonPortrait from "@features/lobby/PersonPortrait";
import {
    usePeopleSlot,
    useSayCrowd,
    type Crowd,
    type PersonAsking,
    type PersonHere,
} from "@features/oncyber-menu/crowd";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { startScreen } from "@styles/tokens/startScreen";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import InlineError from "@ui/components/InlineError";
import TakeOff from "./TakeOff";
import { clearGlass } from "./clearGlass";

export type { PersonAsking, PersonHere };

/** One at a time in the list, and no new list for every render. */
const NO_ASKS: readonly PersonAsking[] = [];

/**
 * The people here, down the right side of the world for whoever pinned them
 * in the menu, whose People panel has the same list. Someone who looks after
 * the place mutes and removes people from it. Asks to speak stand on top of
 * it, also while the list itself is off: they wait for an answer.
 *
 * It never takes the keyboard or stops the world. What else there is to do
 * with someone is in the place's own People panel, behind the heading.
 */
export default function OnScreenPeople({
    people,
    count = people.length,
    on,
    asks = NO_ASKS,
    error,
    onAnswer,
    onMute,
    onRemove,
    onOpen,
    onTakeOff,
}: Omit<Crowd, "count" | "asks"> & {
    count?: number;
    asks?: readonly PersonAsking[];
    /** The list is on the screen, and not only who asks. */
    on: boolean;
    onTakeOff(): void;
}) {
    const { t } = useCyberTranslation();
    // Under a finger nothing hovers: a press on the row brings its buttons.
    const [picked, setPicked] = useState("");
    const [removing, setRemoving] = useState("");
    const asking = onAnswer ? asks : NO_ASKS;
    useSayCrowd({
        people,
        count,
        asks: asking,
        error,
        onAnswer,
        onMute,
        onRemove,
        onOpen,
    });
    const slot = usePeopleSlot();
    if (!on && !asking.length) return null;
    const list = (
        <List
            data-in-column={!!slot || undefined}
            role="region"
            aria-label={t("People")}
            data-part="people"
            data-people-on-screen=""
            data-game-overlay="people"
            data-game-overlay-edge="right"
            data-game-overlay-box="[data-people-box]"
            // The world under it never hears a press or a scroll meant here.
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
        >
            <div data-people-box="">
                {on && (
                    <h2>
                        <button
                            type="button"
                            disabled={!onOpen}
                            onClick={onOpen}
                        >
                            {t("People")} <span>{count}</span>
                        </button>
                    </h2>
                )}
                {asking.map((person) => (
                    <div
                        key={person.id}
                        className="people-row people-asks"
                        role="group"
                        aria-label={`${person.name} ${person.what}`}
                    >
                        <Face {...person} />
                        <span className="people-name">
                            {person.name}
                            <small>{person.what}</small>
                        </span>
                        <Answer
                            no={t("Not now")}
                            yes={t("Yes, let {name}", { name: person.name })}
                            onAnswer={(yes) => onAnswer(person.id, yes)}
                        />
                    </div>
                ))}
                {error && <InlineError message={error} />}
                {on && (
                    <ul>
                        {people.map((person) => {
                            const others = !person.isLocal && !person.role;
                            const speaks = person.mic || person.mic === null;
                            const mute = others && speaks && onMute;
                            const remove = others && onRemove;
                            return removing === person.id ? (
                                <li
                                    key={person.id}
                                    className="people-row people-asks"
                                >
                                    <Face {...person} />
                                    <span className="people-name">
                                        {person.name}
                                        <small>{t("Remove from here?")}</small>
                                    </span>
                                    <Answer
                                        no={t("Keep {name} here", {
                                            name: person.name,
                                        })}
                                        yes={t("Remove {name}", {
                                            name: person.name,
                                        })}
                                        focused
                                        onAnswer={(yes) => {
                                            setRemoving("");
                                            setPicked("");
                                            if (yes) onRemove(person.id);
                                        }}
                                    />
                                </li>
                            ) : (
                                <li
                                    key={person.id}
                                    className="people-row"
                                    data-picked={
                                        picked === person.id || undefined
                                    }
                                    data-tools={!!(mute || remove) || undefined}
                                    onClick={() =>
                                        setPicked((id) =>
                                            id === person.id ? "" : person.id
                                        )
                                    }
                                >
                                    <Face {...person} />
                                    <span
                                        className="people-name"
                                        title={person.name}
                                    >
                                        {person.isLocal
                                            ? t("You")
                                            : person.name}
                                    </span>
                                    {person.mic != null && (
                                        <span
                                            className="people-mic"
                                            role="img"
                                            aria-label={t(
                                                person.mic
                                                    ? "Microphone on"
                                                    : "Muted"
                                            )}
                                        >
                                            <ExperienceControlIcon
                                                name={
                                                    person.mic
                                                        ? "mic"
                                                        : "mic-off"
                                                }
                                                size={19}
                                            />
                                        </span>
                                    )}
                                    <span
                                        className="people-tools"
                                        onClick={(event) =>
                                            event.stopPropagation()
                                        }
                                    >
                                        {mute && (
                                            <button
                                                type="button"
                                                aria-label={t("Mute {name}", {
                                                    name: person.name,
                                                })}
                                                title={t("Mute")}
                                                onClick={() => mute(person.id)}
                                            >
                                                <ExperienceControlIcon
                                                    name="mic-off"
                                                    size={19}
                                                />
                                            </button>
                                        )}
                                        {remove && (
                                            <button
                                                type="button"
                                                aria-label={t("Remove {name}", {
                                                    name: person.name,
                                                })}
                                                title={t("Remove")}
                                                onClick={() =>
                                                    setRemoving(person.id)
                                                }
                                            >
                                                <Icon name="close" size={17} />
                                            </button>
                                        )}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
            {on && <TakeOff label={t("Hide people")} onClick={onTakeOff} />}
        </List>
    );
    return slot ? createPortal(list, slot) : list;
}

const Face = ({ name, avatar }: { name: string; avatar?: string }) => (
    <PersonPortrait name={name} avatar={avatar} size={startScreen.list.face} />
);

/** A cross and a white check: no, and the one thing to press for yes. */
function Answer({
    no,
    yes,
    focused,
    onAnswer,
}: {
    no: string;
    yes: string;
    focused?: boolean;
    onAnswer(yes: boolean): void;
}) {
    return (
        <span
            className="people-answer"
            onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                onAnswer(false);
            }}
        >
            <button
                type="button"
                aria-label={no}
                title={no}
                autoFocus={focused}
                onClick={() => onAnswer(false)}
            >
                <Icon name="close" size={17} />
            </button>
            <button
                type="button"
                className="people-yes"
                aria-label={yes}
                title={yes}
                onClick={() => onAnswer(true)}
            >
                <Icon name="check" size={17} />
            </button>
        </span>
    );
}

const { list } = startScreen;

const List = styled.div`
    position: absolute;
    z-index: 5;
    top: max(24px, env(safe-area-inset-top));
    right: max(24px, env(safe-area-inset-right));
    width: ${list.width}px;
    color: ${base.color.white};
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.2
        var(--oc-font);
    pointer-events: auto;
    /* One of the parts that are pinned (features/oncyber-menu/Pinned). */
    &[data-in-column] {
        position: relative;
        top: auto;
        right: auto;
        width: auto;
    }
    /* The account is back in this corner while something is paid. */
    [data-wallet-activity] > &,
    [data-checkout] > & {
        top: ${lobby.header.experienceHeight}px;
    }
    [data-people-box] {
        /* Wider than it looks, so a row's edge isn't cut off. */
        margin: -4px;
        padding: 4px;
        max-height: min(560px, calc(100dvh - 170px));
        overflow: hidden auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
    }
    h2 {
        margin: 0 0 6px;
        font: inherit;
        button {
            padding: 6px 8px;
            margin-left: -3px;
            border: 0;
            border-radius: ${base.radius.inset}px;
            background: none;
            color: inherit;
            font: ${base.font.weight.medium} 16px / 1.2 var(--oc-font);
            text-shadow: ${lobby.chat.textShadow};
            cursor: pointer;
            &:disabled {
                cursor: default;
            }
            &:hover:not(:disabled) {
                background: ${base.color.line.subtle};
            }
        }
        span {
            margin-left: 3px;
            color: ${base.color.secondary};
            font-variant-numeric: tabular-nums;
        }
    }
    ul {
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .people-row {
        position: relative;
        display: flex;
        align-items: center;
        gap: 10px;
        height: ${list.row}px;
        padding: 0 5px;
        border-radius: 99px;
    }
    .people-asks {
        margin-bottom: 6px;
        ${clearGlass}
        small {
            display: block;
            margin-top: 2px;
            color: ${base.color.secondary};
            font-size: ${base.font.size.sm}px;
        }
    }
    .people-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-shadow: ${lobby.chat.textShadow};
    }
    .people-asks .people-name {
        text-shadow: none;
    }
    .people-mic {
        margin: 0 7px;
        color: ${base.color.secondary};
    }
    .people-tools,
    .people-answer {
        display: flex;
        flex: none;
        gap: 4px;
        button {
            display: grid;
            place-items: center;
            width: ${list.tool}px;
            height: ${list.tool}px;
            margin: 0;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: none;
            color: inherit;
            cursor: pointer;
            &:hover {
                background: ${base.color.line.strong};
            }
        }
    }
    .people-answer .people-yes,
    .people-answer .people-yes:hover {
        background: ${base.color.paper};
        color: ${base.color.paperInk};
    }
    .people-tools {
        display: none;
    }
    .people-row[data-tools] {
        &:is(:hover, :has(:focus-visible), [data-picked]) {
            ${clearGlass}
            .people-tools {
                display: flex;
            }
            .people-mic {
                display: none;
            }
        }
        /* A keyboard gets to the buttons that a mouse brings up. */
        &:not(:hover, :has(:focus-visible), [data-picked]) .people-tools {
            display: flex;
            position: absolute;
            right: 5px;
            opacity: 0;
            pointer-events: none;
        }
    }
    button:focus-visible {
        outline: ${base.focus.width}px solid currentColor;
        outline-offset: ${base.focus.offset}px;
    }
    @media (max-width: 680px) {
        top: max(16px, env(safe-area-inset-top));
        right: max(14px, env(safe-area-inset-right));
        width: ${list.phoneWidth}px;
        [data-people-box] {
            max-height: 42dvh;
        }
    }
`;
