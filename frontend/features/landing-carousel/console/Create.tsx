import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useCyberTranslation } from "@components/context/I18nContext";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import { CreatePanel } from "./CreateStyles";
import { Modal } from "./PanelStyles";

interface Props {
    game: boolean;
    onGameChange: (game: boolean) => void;
    onGallery: () => void;
    onMessage: (message: string) => void;
}

const STARTERS = [
    {
        name: "Start fresh",
        cover: "/landing-build/blank-canvas-1280.webp",
        goal: "make a new 3D game",
    },
    {
        name: "Lantern Tag",
        cover: "/console-home/lantern-tag.jpg",
        goal: "build a game from the Lantern Tag starter",
    },
    {
        name: "Existing game",
        cover: "/console-home/party-plaza.jpg",
        goal: "bring my existing game",
    },
];

const MODES = [
    { name: "Solo", description: "single player" },
    { name: "With friends", description: "multiplayer with friends" },
    { name: "Shared world", description: "a shared world" },
];

const DEVICES = ["Desktop", "Mobile", "Controller"];

function destination(href: string, label: string) {
    return (
        <a className="quiet" href={href} target="_blank" rel="noreferrer">
            {label}
            <Icon name="arrow" />
        </a>
    );
}

function Choice({
    title,
    text,
    cover,
    onClick,
}: {
    title: string;
    text: string;
    cover: string;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            className="card choice"
            onClick={onClick}
            aria-label={title}
            aria-description={text}
        >
            <span className="art">
                <Image
                    fill
                    loading="eager"
                    sizes="(max-width: 620px) 90vw, (max-width: 1200px) 45vw, 610px"
                    draggable={false}
                    src={cover}
                    alt=""
                />
            </span>
            <span className="caption">
                <span>
                    <strong>{title}</strong>
                    {text}
                </span>
                <Icon name="forward" />
            </span>
        </button>
    );
}

export default function Create({
    game,
    onGameChange,
    onGallery,
    onMessage,
}: Props) {
    const { t } = useCyberTranslation();
    const games = gamesPreviewEnabled();
    const [starter, setStarter] = useState(STARTERS[0]);
    const [mode, setMode] = useState(MODES[1]);
    const [devices, setDevices] = useState(["Desktop", "Controller"]);
    const [manualCopy, setManualCopy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const text = useRef<HTMLTextAreaElement>(null);
    const section = useRef<HTMLElement>(null);
    useEffect(() => {
        section.current
            ?.querySelector("button")
            ?.focus({ preventScroll: true });
    }, [game]);

    if (!game || !games) {
        return (
            <CreatePanel ref={section} aria-labelledby="create-title">
                <h2 id="create-title">{t("What will you make?")}</h2>
                <div className="choices">
                    {games && (
                        <Choice
                            title={t("Game")}
                            text={t("Start fresh or bring your own game.")}
                            cover="/studio-assets/avatar-cutout.png"
                            onClick={() => onGameChange(true)}
                        />
                    )}
                    <Choice
                        title={t("Gallery")}
                        text={t("Pick a space and hang your art.")}
                        cover="/landing-build/gallery-previews/white-cube-gpt.webp"
                        onClick={onGallery}
                    />
                </div>
                <div className="destinations">
                    {games && destination("/games/mine", t("My games"))}
                    {destination("/studio", t("Open Studio"))}
                </div>
            </CreatePanel>
        );
    }

    function toggleDevice(device: string) {
        if (!devices.includes(device)) setDevices([...devices, device]);
        else if (devices.length > 1)
            setDevices(devices.filter((d) => d !== device));
        else onMessage(t("Choose at least one control."));
    }

    // As on /about, use this site’s guides so preview deployments give
    // the coding agent the right publishing destination.
    function brief() {
        const site = window.location.origin;
        const controls = new Intl.ListFormat("en").format(devices);
        return [
            `Help me ${starter.goal} on Oncyber.`,
            `Read ${site}/llms.txt and ${site}/games/llms.txt. Inspect this folder first.`,
            starter.name === "Existing game"
                ? "Keep my working game intact. Explain what you would adapt before editing."
                : "If a project exists, ask what to keep before editing.",
            `Build for ${mode.description}. Support ${controls} controls.`,
            "Ask up to three short questions together about the game idea and anything still unclear. Wait for my answers.",
            "Use Oncyber’s movement and animation when they fit. Explain how we’ll get to a playable link.",
            "Handle setup, test the controls on my target devices, and guide me through publishing an unlisted draft for review.",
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
        <CreatePanel
            ref={section}
            className="setup"
            aria-labelledby="create-title"
        >
            <button
                type="button"
                className="quiet"
                onClick={() => onGameChange(false)}
            >
                <Icon name="back" /> {t("Create")}
            </button>
            <h2 id="create-title">{t("Make a game")}</h2>
            <p>
                {t(
                    "Choose a starting point, then copy your brief into a coding agent."
                )}
            </p>
            <div
                className="starters"
                role="group"
                aria-label={t("Starting point")}
            >
                {STARTERS.map((option) => (
                    <button
                        key={option.name}
                        type="button"
                        className="card starter"
                        aria-pressed={starter === option}
                        onClick={() => setStarter(option)}
                    >
                        <img draggable={false} src={option.cover} alt="" />
                        <span>{t(option.name)}</span>
                    </button>
                ))}
            </div>
            <div className="setting" role="group" aria-labelledby="create-mode">
                <h3 id="create-mode">{t("Who’s playing?")}</h3>
                <div>
                    {MODES.map((option) => (
                        <ActionButton
                            key={option.name}
                            className="chip"
                            $shape="pill"
                            aria-pressed={mode === option}
                            onClick={() => setMode(option)}
                        >
                            {t(option.name)}
                        </ActionButton>
                    ))}
                </div>
            </div>
            <div
                className="setting"
                role="group"
                aria-labelledby="create-controls"
            >
                <h3 id="create-controls">{t("Controls")}</h3>
                <div>
                    {DEVICES.map((device) => (
                        <ActionButton
                            key={device}
                            className="chip"
                            $shape="pill"
                            aria-pressed={devices.includes(device)}
                            onClick={() => toggleDevice(device)}
                        >
                            {t(device)}
                        </ActionButton>
                    ))}
                </div>
            </div>
            <div className="actions">
                <div>
                    {copyButton}
                    <button
                        type="button"
                        className="quiet"
                        aria-label={t("Preview prompt")}
                        onClick={() => preview(brief())}
                    >
                        {t("Preview")}
                    </button>
                </div>
                {destination("/about#about-bring", t("How publishing works"))}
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
                <div className="body">
                    <button
                        type="button"
                        className="plain dismiss"
                        aria-label={t("Close preview")}
                        onClick={() => dialog.current.close()}
                    >
                        <Icon name="close" />
                    </button>
                    <h3 id="brief-title">{t("Your game brief")}</h3>
                    <p>
                        {t(
                            starter.name === "Existing game"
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
                        {destination("/docs/build-a-game", t("Game docs"))}
                    </div>
                </div>
            </Modal>
        </CreatePanel>
    );
}
