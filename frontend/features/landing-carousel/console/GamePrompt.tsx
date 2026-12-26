import { useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import { choices, title, type GameBrief } from "./briefMachine";
import { Modal } from "./PanelStyles";

export default function GamePrompt({
    state,
    existing,
    onMessage,
    onContinue,
}: {
    state: GameBrief;
    existing: boolean;
    onMessage(message: string): void;
    onContinue(): void;
}) {
    const { t } = useCyberTranslation();
    const [manualCopy, setManualCopy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const text = useRef<HTMLTextAreaElement>(null);

    // As on /about, use this site's guides so preview deployments give
    // the coding agent the right publishing destination.
    function brief() {
        const site = window.location.origin;
        const [kind, place, players, controls] = state.answers;
        const name = title(state);
        const mode = [
            "single player",
            "multiplayer with friends",
            "a shared world",
        ][choices[2].indexOf(players)];
        return [
            t(
                existing
                    ? "Help me bring my existing game to Oncyber."
                    : "Help me make a new 3D game on Oncyber."
            ),
            t(
                "Read {site}/llms.txt and {site}/games/llms.txt. Inspect this folder first.",
                { site }
            ),
            t(
                existing
                    ? "Keep my working game intact. Explain what you would adapt before editing."
                    : "If a project exists, ask what to keep before editing."
            ),
            t("Game idea — {kind}. Setting — {place}.", {
                kind: choices[0].includes(kind) ? t(kind) : kind,
                place: choices[1].includes(place) ? t(place) : place,
            }),
            ...(!existing && state.plan?.theme === "empty"
                ? [
                      t(
                          "Start on the original Oncyber Studio grid with wireframe hills against a black sky. Show the player's avatar in a pulled-back perspective view, halfway between eye level and isometric."
                      ),
                  ]
                : []),
            t("Build for {mode}. Support {controls} controls.", {
                mode: mode ? t(mode) : players,
                controls,
            }),
            ...(name ? [t("Call it “{name}”.", { name })] : []),
            ...(state.edits.length
                ? [
                      t("Include these scene changes in order."),
                      ...state.edits.map((edit) => "- " + edit.request),
                  ]
                : []),
            t(
                "Ask up to three short questions together about anything still unclear. Wait for my answers."
            ),
            t(
                "Use Oncyber’s movement and animation when they fit. Explain how we’ll get to a playable link."
            ),
            t(
                "Handle setup, test the controls on my target devices, and guide me through publishing an unlisted draft for review."
            ),
        ].join("\n");
    }
    function preview(prompt: string, manual = false) {
        if (!dialog.current) return;
        text.current.value = prompt;
        setManualCopy(manual);
        if (!dialog.current.open) dialog.current.showModal();
        if (manual) {
            text.current.focus();
            text.current.select();
        }
    }

    async function copy() {
        const prompt = brief();
        try {
            await navigator.clipboard.writeText(prompt);
        } catch {
            preview(prompt, true);
            return;
        }
        dialog.current?.close();
        onMessage(t("Prompt copied"));
    }
    const copyButton = (
        <ActionButton
            className="copy"
            $shape="pill"
            $variant="white"
            onClick={copy}
        >
            <Icon name="copy" /> {t("Copy prompt")}
        </ActionButton>
    );

    return (
        <>
            <div className="options">
                <ActionButton $shape="pill" $variant="white" onClick={copy}>
                    <Icon name="copy" /> {t("On my computer")}
                </ActionButton>
                <ActionButton $shape="pill" onClick={onContinue}>
                    {t("Keep going here")} <Icon name="forward" />
                </ActionButton>
            </div>
            <div className="prompt-links">
                <button
                    type="button"
                    className="plain"
                    onClick={() => preview(brief())}
                >
                    {t("Preview prompt")}
                </button>
                <a
                    className="plain"
                    href="/about#about-bring"
                    target="_blank"
                    rel="noreferrer"
                >
                    {t("How publishing works")} <Icon name="arrow" />
                </a>
            </div>
            <Modal
                ref={dialog}
                aria-labelledby="brief-title"
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        event.stopPropagation();
                        event.preventDefault();
                        event.currentTarget.close();
                    }
                }}
                onClick={(event) => {
                    if (event.target === event.currentTarget)
                        event.currentTarget.close();
                }}
            >
                <button
                    type="button"
                    className="plain dismiss"
                    aria-label={t("Close preview")}
                    onClick={() => dialog.current.close()}
                >
                    <Icon name="close" />
                </button>
                <div className="body">
                    <h3 id="brief-title">{t("Your game brief")}</h3>
                    <p>
                        {t(
                            existing
                                ? "Open your game folder in your coding agent and paste this prompt."
                                : "Open an empty folder in your coding agent and paste this prompt."
                        )}
                    </p>
                    {manualCopy && (
                        <p role="alert">
                            {t("Copy the selected text manually.")}
                        </p>
                    )}
                    <textarea
                        ref={text}
                        aria-label={t("Prompt")}
                        readOnly
                        rows={7}
                    />
                    <div className="actions">
                        {copyButton}
                        <a
                            className="plain"
                            href="/docs/build-a-game"
                            target="_blank"
                            rel="noreferrer"
                        >
                            {t("Game docs")} <Icon name="arrow" />
                        </a>
                    </div>
                </div>
            </Modal>
        </>
    );
}
