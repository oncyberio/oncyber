import React, { useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { dockMetrics } from "@features/content-host/dockPanelStyles";
import PersonPortrait from "@features/lobby/PersonPortrait";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import InlineError from "@ui/components/InlineError";
import { useCrowd } from "./crowd";
import { MenuAction, People, Words } from "./MenuParts";

/**
 * Everyone in this place. Whoever looks after it answers who asks to speak,
 * and mutes or removes people. Pinned, the same list stands down the side of
 * the world (features/content-host/OnScreenPeople).
 */
export default function PeoplePage({
    onLeave,
}: {
    /** The menu gives way to a panel this opens. */
    onLeave(open: () => void): void;
}) {
    const { t } = useCyberTranslation();
    const crowd = useCrowd();
    const [removing, setRemoving] = useState("");
    if (!crowd) return <Words>{t("Nobody else is here right now.")}</Words>;
    const { people, asks, error, onAnswer, onMute, onRemove, onOpen } = crowd;
    return (
        <>
            {error && <InlineError message={error} />}
            <People>
                {asks.map(({ id, name, avatar, what }) => (
                    <li key={`asks:${id}`}>
                        <Face name={name} avatar={avatar} />
                        <span className="who">
                            {name}
                            <small>{what}</small>
                        </span>
                        <button
                            type="button"
                            data-first=""
                            aria-label={t("Yes, let {name}", { name })}
                            onClick={() => onAnswer(id, true)}
                        >
                            {t("Let in")}
                        </button>
                        <button
                            type="button"
                            aria-label={t("Not now, {name}", { name })}
                            onClick={() => onAnswer(id, false)}
                        >
                            {t("Not now")}
                        </button>
                    </li>
                ))}
                {people.map(({ id, name, avatar, isLocal, role, mic }) => {
                    const others = !isLocal && !role;
                    const speaks = mic || mic === null;
                    return (
                        <li key={id}>
                            <Face name={name} avatar={avatar} />
                            {removing === id ? (
                                <>
                                    <span className="who">
                                        {name}
                                        <small>{t("Remove from here?")}</small>
                                    </span>
                                    <button
                                        type="button"
                                        autoFocus
                                        aria-label={t("Keep {name} here", {
                                            name,
                                        })}
                                        onClick={() => setRemoving("")}
                                    >
                                        {t("Keep")}
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={t("Remove {name}", {
                                            name,
                                        })}
                                        onClick={() => {
                                            setRemoving("");
                                            onRemove(id);
                                        }}
                                    >
                                        {t("Remove")}
                                    </button>
                                </>
                            ) : (
                                <>
                                    <span className="who" title={name}>
                                        {isLocal ? t("You") : name}
                                    </span>
                                    {others && speaks && onMute && (
                                        <button
                                            type="button"
                                            aria-label={t("Mute {name}", {
                                                name,
                                            })}
                                            onClick={() => onMute(id)}
                                        >
                                            {t("Mute")}
                                        </button>
                                    )}
                                    {others && onRemove && (
                                        <button
                                            type="button"
                                            aria-label={t("Remove {name}", {
                                                name,
                                            })}
                                            onClick={() => setRemoving(id)}
                                        >
                                            {t("Remove")}
                                        </button>
                                    )}
                                    {mic != null && (
                                        <span
                                            className="mic"
                                            role="img"
                                            aria-label={t(
                                                mic ? "Microphone on" : "Muted"
                                            )}
                                        >
                                            <ExperienceControlIcon
                                                name={mic ? "mic" : "mic-off"}
                                                size={20}
                                            />
                                        </span>
                                    )}
                                </>
                            )}
                        </li>
                    );
                })}
            </People>
            {onOpen && (
                <MenuAction
                    label={t("More with the people here")}
                    tone="quiet"
                    leads
                    onClick={() => onLeave(onOpen)}
                />
            )}
        </>
    );
}

const Face = (person: { name: string; avatar?: string }) => (
    <PersonPortrait {...person} size={dockMetrics.portrait} />
);
