import { useEffect, useRef, useState } from "react";
import styled, { keyframes } from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { baseTokens as base } from "@styles/tokens";
import { consoleCreate as create } from "@styles/tokens/consoleCreate";
import Viewport, { type Capture } from "@features/world-builder/Viewport";
import { names } from "@features/world-builder/commands";
import Icon from "../components/Icon";
import MakerIcons from "./MakerIcons";
import type { Outfit } from "./AvatarLooks";
import { usePreviewAvatar } from "./previewAvatar";
import { useCloudDraft } from "./useCloudDraft";

export default function CloudEditor({
    maker,
    outfit,
    back,
}: {
    maker: string;
    outfit?: Outfit;
    back: () => void;
}) {
    const { t } = useCyberTranslation();
    const {
        plan,
        prompt,
        setPrompt,
        submit,
        undo,
        canUndo,
        error,
        selected,
        select,
        exportPlan,
    } = useCloudDraft();
    const capture = useRef<Capture>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const [walking, walk] = useState(false);
    const [reset, setReset] = useState(0);
    const [zoom, setZoom] = useState(0);
    const avatar = usePreviewAvatar(outfit, plan.theme === "empty");
    const item = plan.items.find((i) => i.id === selected);
    const suggestions = [
        plan.time === "night" ? "Make it sunset" : "Make it night",
        item
            ? "Paint it blue"
            : plan.theme === "empty"
            ? "Add a tree"
            : "Line the path with lamps",
        item ? "Remove it" : "Add a pond",
    ];
    useEffect(() => {
        // Keep the keyboard closed until touch users tap the composer.
        if (window.matchMedia?.("(pointer: fine)")?.matches)
            input.current?.focus({ preventScroll: true });
    }, []);
    function leave() {
        walk(false);
        select("");
    }
    return (
        <Workspace
            onKeyDownCapture={(event) => {
                // Escape exits the play test first, then the console editor.
                if (walking && event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    leave();
                }
            }}
        >
            <div
                className="world"
                onKeyDown={(e) => {
                    if (
                        e.target instanceof HTMLCanvasElement &&
                        (walking || e.key !== "Escape")
                    )
                        e.stopPropagation();
                }}
            >
                <Viewport
                    plan={plan}
                    avatar={avatar}
                    capture={capture}
                    selected={selected}
                    select={select}
                    view={walking ? "walk" : "orbit"}
                    reset={reset}
                    zoom={zoom}
                    focus={0}
                    leave={leave}
                />
                <div className="overlay">
                    <button
                        type="button"
                        onClick={() => {
                            select("");
                            walk(!walking);
                        }}
                    >
                        <Icon name={walking ? "back" : "play"} />
                        {t(walking ? "Edit" : "Play")}
                    </button>
                    {!walking && (
                        <>
                            {[-1, 1].map((delta) => {
                                const label = t(
                                    delta > 0 ? "Zoom in" : "Zoom out"
                                );
                                return (
                                    <button
                                        key={delta}
                                        type="button"
                                        aria-label={label}
                                        title={label}
                                        onClick={() =>
                                            setZoom((z) => z + delta)
                                        }
                                    >
                                        {delta > 0 ? <Icon name="plus" /> : "−"}
                                    </button>
                                );
                            })}
                            <button
                                type="button"
                                aria-label={t("Reset camera")}
                                title={t("Reset camera")}
                                onClick={() => setReset((r) => r + 1)}
                            >
                                <Icon name="refresh" />
                            </button>
                        </>
                    )}
                </div>
                <div className="hint">
                    <span>
                        {t(
                            walking
                                ? "WASD to move · Drag to look"
                                : "Drag to orbit · Scroll to zoom"
                        )}
                    </span>
                    <span>
                        {t(
                            walking
                                ? "Drag left to walk · Right to look"
                                : "Drag to orbit · Tap to select"
                        )}
                    </span>
                </div>
            </div>
            <div className="tools">
                <div className="bar">
                    <strong>
                        {t("Cloud")} <MakerIcons cloud />
                    </strong>
                    <button
                        type="button"
                        aria-label={t("Back to Make a game")}
                        onClick={back}
                    >
                        <Icon name="close" size={22} />
                    </button>
                </div>
                <div className="intro">
                    <h2>{plan.title}</h2>
                    <p>
                        {t(
                            canUndo
                                ? "Download your plan and import it in the full editor to publish."
                                : "Describe a change or pick one to try."
                        )}
                    </p>
                </div>
                <div className="composer">
                    {error && <p role="alert">{error}</p>}
                    <div className="suggestions">
                        {suggestions.map((text) => (
                            <button
                                key={text}
                                lang="en"
                                type="button"
                                onClick={() => {
                                    walk(false);
                                    submit(text);
                                }}
                            >
                                {text}
                            </button>
                        ))}
                    </div>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (prompt.trim()) {
                                walk(false);
                                submit(prompt);
                            }
                        }}
                    >
                        {item && (
                            <button
                                className="selection"
                                type="button"
                                onClick={() => select("")}
                            >
                                {t(names[item.kind])}
                                <Icon name="close" size={14} />
                            </button>
                        )}
                        <textarea
                            ref={input}
                            value={prompt}
                            maxLength={1200}
                            onChange={(e) => setPrompt(e.target.value)}
                            aria-label={t("Describe a change")}
                            placeholder={t("What would you change?")}
                            onKeyDown={(e) => {
                                if (
                                    e.key === "Enter" &&
                                    !e.shiftKey &&
                                    !e.nativeEvent.isComposing
                                ) {
                                    e.preventDefault();
                                    e.currentTarget.form.requestSubmit();
                                }
                            }}
                        />
                        <div className="actions">
                            <button
                                type="button"
                                onClick={() => {
                                    leave();
                                    undo();
                                }}
                                disabled={!canUndo}
                            >
                                <Icon name="back" size={15} />
                                {t("Undo")}
                            </button>
                            <button
                                type="submit"
                                aria-label={t("Apply edit")}
                                disabled={!prompt.trim()}
                            >
                                <Icon name="up" size={21} />
                            </button>
                        </div>
                    </form>
                    <div className="project-actions">
                        <button
                            type="button"
                            onClick={exportPlan}
                            title={t(
                                "Import plan.json in the full editor to keep working."
                            )}
                        >
                            {t("Download plan")}
                        </button>
                        <a href={maker} rel="noreferrer">
                            {t("Full editor")}
                            <Icon name="forward" size={16} />
                        </a>
                    </div>
                </div>
            </div>
        </Workspace>
    );
}

const appear = keyframes`
    from {opacity: 0}
    to {opacity: 1}
`;
const { white, black, line } = base.color;
const Workspace = styled.div`
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(310px, 32%, 530px);
    color: ${white};
    font-size: clamp(14px, 1.03vw, 19px);
    @media (prefers-reduced-motion: no-preference) {
        animation: ${appear} 330ms 130ms both;
    }
    button,
    a,
    strong {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.46em;
        font: inherit;
        letter-spacing: inherit;
        color: inherit;
        background: transparent;
        border: 0;
        padding: 0;
        text-decoration: none;
    }
    button,
    a {
        min-height: 36px;
        cursor: pointer;
        touch-action: manipulation;
    }
    button:disabled {
        cursor: default;
        opacity: 0.36;
    }
    button:focus-visible,
    a:focus-visible {
        outline: 2px solid;
        outline-offset: 2px;
    }
    .world {
        position: relative;
        overflow: hidden;
        min-height: 0;
        isolation: isolate;
    }
    canvas {
        display: block;
        width: 100%;
        height: 100%;
        touch-action: none;
        cursor: grab;
        outline: none;
    }
    canvas:active {
        cursor: grabbing;
    }
    .world p {
        background: ${create.panel};
        padding: 1.5em;
    }
    .overlay {
        position: absolute;
        top: 1.35em;
        left: 1.35em;
        display: flex;
        gap: 0.5em;
    }
    .overlay button {
        min-height: 40px;
        min-width: 40px;
        border-radius: 999px;
        background: ${black}9;
        backdrop-filter: blur(12px);
    }
    .overlay button:first-child {
        padding-inline: 1.3em;
        font-weight: 500;
        background: ${white};
        color: ${black};
    }
    .hint {
        position: absolute;
        bottom: 0;
        width: 100%;
        padding: 3em 0.5em 1.4em;
        pointer-events: none;
        font-size: 0.92em;
        text-align: center;
        background: linear-gradient(transparent, ${black}9);
    }
    .hint span + span {
        display: none;
    }
    @media (pointer: coarse) {
        .hint span:first-child {
            display: none;
        }
        .hint span + span {
            display: inline;
        }
    }
    .tools {
        min-width: 0;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        scrollbar-width: thin;
        padding: clamp(14px, 1.65vw, 36px);
        background: ${create.panel};
        gap: 1.3em;
    }
    .bar,
    .actions,
    .project-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }
    .bar strong {
        font-size: 1.25em;
        font-weight: 500;
        letter-spacing: -0.04em;
    }
    .bar button {
        width: 36px;
        margin-right: -6px;
        border-radius: 50%;
    }
    h2 {
        overflow-wrap: anywhere;
        margin: 0;
        font-size: clamp(26px, 2.45vw, 50px);
        line-height: 1.1;
        font-weight: 500;
        letter-spacing: -0.05em;
    }
    p {
        margin: 0.55em 0 0;
        color: ${create.secondary};
        line-height: 1.4;
        text-wrap: pretty;
    }
    .composer {
        margin-top: auto;
        display: grid;
        gap: 1em;
    }
    .suggestions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45em;
    }
    .suggestions button,
    .selection {
        padding: 0.48em 0.9em;
        min-height: 34px;
        border-radius: 999px;
        border: 1px solid ${line.strong};
        font-size: 0.92em;
        text-align: left;
    }
    button:not(:disabled):hover {
        background: ${line.soft};
    }
    form {
        padding: 0.85em;
        background: ${line.subtle};
        border-radius: ${base.radius.card}px;
        border: 1px solid ${line.strong};
    }
    form:focus-within {
        border-color: ${line.selected};
    }
    textarea {
        display: block;
        resize: none;
        width: 100%;
        height: clamp(64px, 10vh, 180px);
        background: none;
        outline: 0;
        border: 0;
        padding: 0.18em;
        color: inherit;
        font: inherit;
        font-size: max(1.04em, 16px);
        line-height: 1.35;
    }
    textarea::placeholder {
        color: ${base.color.muted};
    }
    .selection {
        margin-bottom: 0.75em;
    }
    .actions button[type="submit"] {
        border-radius: 50%;
        width: 36px;
        background: ${white};
        color: ${black};
    }
    .project-actions {
        font-size: 0.93em;
        color: ${create.secondary};
    }
    .project-actions button:hover,
    .project-actions a:hover {
        color: ${white};
        background: transparent;
    }
    @media (max-width: 760px) and (orientation: portrait) {
        grid-template-columns: 100%;
        grid-template-rows: 45% 55%;
        .tools {
            padding: 12px 16px;
            gap: 8px;
        }
        .intro p {
            display: none;
        }
        .intro h2 {
            font-size: 21px;
            margin-top: 5px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        @media (max-height: 780px) {
            .intro {
                display: none;
            }
        }
        .bar {
            position: absolute;
            top: 1.35em;
            right: 1.35em;
        }
        .bar strong {
            display: none;
        }
        .bar button {
            background: ${black}9;
            backdrop-filter: blur(12px);
            margin-right: 0;
            min-height: 40px;
            width: 40px;
        }
        .composer {
            gap: 9px;
            margin-top: auto;
        }
        textarea {
            height: 54px;
        }
        .suggestions {
            gap: 6px;
            @media (max-height: 700px) {
                button:last-child {
                    display: none;
                }
            }
        }
        .suggestions button {
            white-space: nowrap;
            font-size: 13px;
        }
        form {
            padding: 0.66em;
        }
        .hint {
            padding-bottom: 10px;
        }
    }
    @media (max-height: 560px) and (orientation: landscape) {
        grid-template-columns: minmax(0, 1fr) min(46%, 360px);
        .tools {
            padding: 10px;
            gap: 8px;
        }
        .intro,
        .suggestions {
            display: none;
        }
        .composer {
            gap: 5px;
        }
        textarea {
            height: 46px;
        }
        form {
            padding: 5px;
        }
        .hint {
            font-size: 11px;
        }
    }
`;
