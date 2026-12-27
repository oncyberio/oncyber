import React, { useLayoutEffect, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import Shortcut, { useShortcutDevice } from "@features/controller/Shortcut";
import PersonPortrait from "@features/lobby/PersonPortrait";
import type { PartyPerson } from "@features/party/partyLine";
import { plainClick, type StartPage, type StartWord } from "./startActions";
import { Words } from "./startStyles";

/**
 * The big actions, one under the other, as large as the window lets the
 * longest of them be. The one in focus is white, with the key that presses
 * it in the margin.
 */
export default function StartWords({
    words,
    kept,
    open,
    people,
    onKeep,
}: {
    words: readonly StartWord[];
    /** The one the choice comes back to. */
    kept?: string;
    /** A panel has the focus: these are out of reach until it closes. */
    open: StartPage | null;
    /** Who is in the party. */
    people: readonly PartyPerson[];
    onKeep(id: string): void;
}) {
    const { t } = useCyberTranslation();
    const device = useShortcutDevice();
    const nav = useRef<HTMLElement>(null);
    const [widest, setWidest] = useState(1);
    const says = words.map(({ label, note }) => t(label) + (note ?? "")).join();
    useLayoutEffect(() => {
        const size = parseFloat(getComputedStyle(nav.current).fontSize) || 1;
        const wide = Math.max(
            ...Array.from(nav.current.children, (one) =>
                one.matches("a,button") ? (one as HTMLElement).offsetWidth : 0
            )
        );
        setWidest(Math.max(1, wide / size));
    }, [says, people.length, device]);
    // Before the panel takes the focus.
    useLayoutEffect(() => {
        nav.current.toggleAttribute("inert", !!open);
    }, [open]);
    const at = Math.max(
        0,
        words.findIndex(({ id }) => id === kept)
    );
    return (
        <Words
            ref={nav}
            aria-label={t("Menu")}
            data-zone="words"
            style={
                {
                    "--count": words.length,
                    "--widest": widest.toFixed(3),
                    "--at": at,
                } as React.CSSProperties
            }
        >
            {words.map((word, index) => {
                const { id, label, note, count, keys, page, href, run } = word;
                const shared = {
                    "data-menu-row": id,
                    "data-menu-pad": keys?.pad,
                    "data-opens": page,
                    "data-kept": index === at ? "" : undefined,
                    "aria-keyshortcuts": keys?.keyboard,
                    onFocus: () => onKeep(id),
                };
                const inside = (
                    <>
                        <span>{t(label)}</span>
                        {word.faces && people.length > 0 && (
                            <span className="faces" aria-hidden="true">
                                {people.slice(0, 4).map((one) => (
                                    <PersonPortrait
                                        key={one.id}
                                        name={one.name}
                                        avatar={one.avatar}
                                        size={30}
                                    />
                                ))}
                            </span>
                        )}
                        {count != null && (
                            <span className="count">{count}</span>
                        )}
                        {note && <span className="note">{note}</span>}
                        {/* The way back does it too (./useHoldBack). */}
                        {id === "leave" && device && (
                            <span className="note" aria-hidden="true">
                                {t("Hold")}
                                <Shortcut keyboard="Escape" pad="menu-back" />
                            </span>
                        )}
                    </>
                );
                return href ? (
                    <a
                        key={id}
                        {...shared}
                        href={href}
                        onClick={(event) => {
                            if (!plainClick(event)) return;
                            event.preventDefault();
                            run();
                        }}
                    >
                        {inside}
                    </a>
                ) : (
                    <button
                        key={id}
                        {...shared}
                        type="button"
                        aria-expanded={page ? open === page : undefined}
                        onClick={run}
                    >
                        {inside}
                    </button>
                );
            })}
            <span className="cursor" aria-hidden="true">
                <Shortcut keyboard="Enter" pad="menu-select" />
            </span>
        </Words>
    );
}
