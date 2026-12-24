import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import Icon from "../components/Icon";
import { useCyberTranslation } from "@components/context/I18nContext";

const Curtain = styled.dialog`
    position: fixed;
    inset: 0;
    margin: 0;
    padding: 0;
    border: none;
    background: ${base.color.black};
    color: ${base.color.white};
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    overflow: hidden;
    transition: opacity ${stage.bootFade}ms ${base.motion.ease};
    &::backdrop {
        background: transparent;
    }
    video {
        width: 100%;
        height: 100%;
        object-fit: cover;
        transition: transform ${stage.bootFade}ms ${base.motion.ease};
    }
    &[data-ending="true"] {
        opacity: 0;
    }
    &[data-ending="true"] video {
        transform: scale(1.2);
    }
    button {
        position: absolute;
        right: 4.8vw;
        bottom: max(5vh, env(safe-area-inset-bottom));
        cursor: pointer;
        padding: 12px 16px;
        display: inline-flex;
        align-items: center;
        border: 0;
        border-radius: ${base.radius.panel}px;
        gap: 6px;
        color: inherit;
        background: ${base.color.frame};
        opacity: 0.7;
        font: inherit;
    }
    button.audio {
        left: max(4.8vw, env(safe-area-inset-left));
        right: auto;
        padding: 12px;
        border-radius: 50%;
    }
    button:hover,
    button:focus-visible {
        opacity: 1;
    }
    button:focus-visible {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    @media (orientation: portrait) {
        video {
            /* Render at the displayed size and fade the letterbox edges to black. */
            position: absolute;
            inset: 0 auto 0 -35%;
            width: 170%;
            height: auto;
            aspect-ratio: 16/9;
            margin-block: auto;
            mask-image: linear-gradient(
                transparent,
                ${base.color.black} 12%,
                ${base.color.black} 88%,
                transparent
            );
        }
        &[data-ending="true"] video {
            transform: scale(1.118);
        }
    }
`;
const playedKey = "oncyber:console-startup";
let attempted = false;

export function shouldPlay(replay: boolean) {
    if (replay) return true;
    if (
        attempted ||
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    )
        return false;
    if (
        (navigator as Navigator & { connection?: { saveData?: boolean } })
            .connection?.saveData
    )
        return false;
    try {
        return sessionStorage.getItem(playedKey) !== "1";
    } catch {
        return true;
    }
}

/** A short first visit only. No network request for a returning visitor.
 * Keep all input inside the dialog until the scene is ready to receive it. */
export default function Power({
    muted,
    onDone,
    replay = false,
}: {
    muted: boolean;
    onDone: () => void;
    replay?: boolean;
}) {
    const { t } = useCyberTranslation();
    const video = useRef<HTMLVideoElement>(null);
    // Only show this control if the browser forced silent playback.
    // A saved mute preference should always win.
    const [silent, setSilent] = useState<boolean | null>(null);
    const curtain = useRef<HTMLDialogElement>(null);
    const done = useRef(onDone);
    done.current = onDone;
    const [ending, setEnding] = useState(false);
    const [closed, setClosed] = useState(false);
    const skip = useRef<() => void>(() => {});
    useEffect(() => {
        const modal = curtain.current,
            clip = video.current;
        if (!modal || !clip) return;
        let disposed = false,
            timer = 0,
            frame = 0;
        function close() {
            if (disposed) return;
            disposed = true;
            clearTimeout(timer);
            cancelAnimationFrame(frame);
            if (modal.open) modal.close();
            if (clip.hasAttribute("src")) clip.pause();
            setClosed(true);
            done.current();
        }
        skip.current = close;
        const poll = () => {
            if (disposed) return;
            try {
                if (
                    Array.from(navigator.getGamepads?.() || []).some((pad) =>
                        pad?.buttons.some((button) => button.pressed)
                    )
                )
                    return close();
            } catch {
                /* No controller permission on this origin. */
            }
            if (clip.currentTime >= 3.57) {
                setEnding(true);
                clearTimeout(timer);
                timer = window.setTimeout(close, stage.bootFade);
                return;
            }
            frame = requestAnimationFrame(poll);
        };
        // Delay until React has committed the page, including under Strict Mode.
        frame = requestAnimationFrame(() => {
            if (!modal?.isConnected || !modal.showModal || !shouldPlay(replay))
                return close();
            attempted = true;
            try {
                sessionStorage.setItem(playedKey, "1");
            } catch {}
            modal.showModal();
            clip.volume = 0.77;
            clip.muted = muted;
            timer = window.setTimeout(close, 5800);
            clip.src = "/console-home/startup.mp4";
            clip.play().catch(() => {
                if (disposed) return;
                if (clip.muted) return close();
                clip.muted = true;
                setSilent(true);
                clip.play().catch(close);
            });
            poll();
        });
        return () => {
            disposed = true;
            clearTimeout(timer);
            cancelAnimationFrame(frame);
            if (modal?.open) modal.close();
            if (clip?.hasAttribute("src")) clip.pause();
        };
    }, [replay, muted]);
    if (closed) return null;
    return (
        <Curtain
            data-console-boot=""
            ref={curtain}
            aria-label="Oncyber startup"
            data-ending={ending}
            onCancel={(e) => {
                e.preventDefault();
                skip.current();
            }}
            onClick={() => skip.current()}
            onKeyDown={(e) => {
                if (e.key !== "Tab") {
                    e.preventDefault();
                    e.stopPropagation();
                    skip.current();
                }
            }}
        >
            <video
                aria-hidden="true"
                playsInline
                ref={video}
                onError={() => skip.current()}
                onEnded={() => skip.current()}
            />
            <button type="button">
                {t("Skip")} <Icon name="forward" />
            </button>
            {silent !== null && !muted && (
                <button
                    type="button"
                    className="audio"
                    aria-label={t(silent ? "Enable sound" : "Mute sound")}
                    title={t(silent ? "Enable sound" : "Mute sound")}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ")
                            event.stopPropagation();
                    }}
                    onClick={(event) => {
                        event.stopPropagation();
                        const clip = video.current;
                        clip.muted = !clip.muted;
                        setSilent(clip.muted);
                    }}
                >
                    <Icon name={silent ? "muted" : "sound"} size={20} />
                </button>
            )}
        </Curtain>
    );
}
