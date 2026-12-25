import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import PanelBoundary from "./PanelBoundary";
import MakerIcons from "./MakerIcons";
import { useCyberTranslation } from "@components/context/I18nContext";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import type { Destination } from "./navigation";
import { CloudFrame, CreatePanel, ChoiceStage } from "./CreateStyles";
import { Modal } from "./PanelStyles";

const CloudEditor = dynamic(() => import("./CloudEditor"), { ssr: false });
const cloudCover = "/console-home/wonder-pier.webp";

interface Props {
    step: "create" | "game" | "brief" | "cloud";
    onStep: (target: Destination) => void;
    initialCover?: string;
    onPreview: (cover: string) => void;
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

type Choice = {
    title: string;
    outcome: string;
    description: string;
    cover: string;
    characters?: boolean;
    target: Destination;
};

function Choices({
    options,
    title,
    links,
    expandFrom,
    initialTarget,
    onStep,
    onPreview,
}: Pick<Props, "onPreview" | "onStep"> & {
    initialTarget?: Destination;
    options: Choice[];
    title: string;
    links: React.ReactNode;
    expandFrom?: React.MutableRefObject<DOMRect>;
}) {
    const { t } = useCyberTranslation();
    const [selected, setSelected] = useState(initialTarget);
    const row = useRef<HTMLDivElement>(null);
    const current =
        options.find((option) => option.target === selected) ?? options[0];
    useEffect(() => {
        row.current
            ?.querySelector<HTMLElement>(".choice[data-preview]")
            ?.focus({ preventScroll: true });
    }, []);
    useEffect(() => onPreview(current.cover), [current.cover, onPreview]);

    return (
        <ChoiceStage aria-labelledby="create-title">
            <div className="intro">
                <h2 id="create-title">{title}</h2>
                <p>{t(current.description)}</p>
            </div>
            <div className="choices" ref={row}>
                {options.map((option) => {
                    const props = {
                        className: "choice",
                        "aria-label": t(option.title),
                        "aria-description": t(option.description),
                        "data-preview": current === option || undefined,
                        onFocus: () => setSelected(option.target),
                        onPointerEnter: (event: React.PointerEvent) => {
                            if (event.pointerType === "mouse")
                                setSelected(option.target);
                        },
                    };
                    const content = (
                        <>
                            {option.characters ? (
                                <Image
                                    fill
                                    sizes="(max-width: 790px) 32vw, 360px"
                                    draggable={false}
                                    className="characters"
                                    src="/studio-assets/avatar-cutout.png"
                                    alt=""
                                />
                            ) : (
                                <img
                                    draggable={false}
                                    src={option.cover}
                                    alt=""
                                />
                            )}
                            <span>
                                {t(option.title)}
                                {option.target === "cloud" ||
                                option.target === "brief" ? (
                                    <MakerIcons
                                        cloud={option.target === "cloud"}
                                    />
                                ) : (
                                    <Icon name="forward" />
                                )}
                            </span>
                            <small>{t(option.outcome)}</small>
                        </>
                    );
                    return (
                        <button
                            key={option.target}
                            {...props}
                            type="button"
                            onClick={(event) => {
                                if (option.target === "cloud")
                                    expandFrom.current =
                                        event.currentTarget.getBoundingClientRect();
                                onPreview(option.cover);
                                onStep(option.target);
                            }}
                        >
                            {content}
                        </button>
                    );
                })}
            </div>
            <div className="destinations">{links}</div>
        </ChoiceStage>
    );
}

export default function Create({
    step,
    onStep,
    initialCover,
    onPreview,
    onMessage,
}: Props) {
    const { t } = useCyberTranslation();
    const games = gamesPreviewEnabled();
    const [method, setMethod] = useState<Destination>("cloud");
    const [starter, setStarter] = useState(STARTERS[0]);
    const [mode, setMode] = useState(MODES[1]);
    const [devices, setDevices] = useState(["Desktop", "Controller"]);
    const [manualCopy, setManualCopy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const text = useRef<HTMLTextAreaElement>(null);
    const section = useRef<HTMLElement>(null);
    const expandFrom = useRef<DOMRect>();
    const frame = useRef<HTMLElement>(null);
    const maker = process.env.NEXT_PUBLIC_GAME_MAKER_HREF;
    const menu = step === "create" || !games;
    const methods = step === "game" && !!maker;
    useEffect(() => {
        if (!menu && !methods)
            section.current
                ?.querySelector("button")
                ?.focus({ preventScroll: true });
    }, [menu, methods]);

    useLayoutEffect(() => {
        const el = frame.current,
            from = expandFrom.current;
        if (
            step !== "cloud" ||
            !el ||
            !from ||
            !el.animate ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
        )
            return;
        const to = el.getBoundingClientRect();
        const motion = el.animate(
            [
                {
                    transform: `translate(${from.left - to.left}px, ${
                        from.top - to.top
                    }px) scale(${from.width / to.width}, ${
                        from.height / to.height
                    })`,
                },
                { transform: "none" },
            ],
            { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" }
        );
        return () => motion.cancel();
    }, [step]);

    if (step === "cloud" && maker && games)
        return (
            <CloudFrame aria-label={t("Cloud")} ref={frame}>
                <PanelBoundary
                    name="cloud"
                    onFailure={() => {
                        onMessage(t("Couldn’t open Cloud. Try again."));
                        onStep("back");
                    }}
                >
                    <CloudEditor maker={maker} back={() => onStep("back")} />
                </PanelBoundary>
            </CloudFrame>
        );

    if (menu) {
        const options: Choice[] = [
            {
                title: "Hangout",
                outcome: "Meet friends",
                description:
                    "Choose a space for friends and make it yours in Studio.",
                cover: "/landing-build/gallery-previews/loft-gpt-1280.webp",
                target: "Hangouts",
            },
            {
                title: "Gallery",
                outcome: "Show art",
                description: "Choose a gallery and hang your art in Studio.",
                cover: "/landing-build/gallery-previews/white-cube-gpt-1280.webp",
                target: "Templates",
            },
        ];
        if (games)
            options.unshift({
                title: "Game",
                outcome: maker ? "Edit or code" : "Code a game",
                description: maker
                    ? "Try a sample scene or build with a coding agent."
                    : "Start fresh or bring your own game.",
                cover: STARTERS[0].cover,
                target: "game",
                characters: true,
            });
        return (
            <Choices
                key="create"
                initialTarget={
                    options.find((option) => option.cover === initialCover)
                        ?.target
                }
                title={t("What will you make?")}
                options={options}
                onStep={onStep}
                onPreview={onPreview}
                links={
                    <>
                        {games && destination("/games/mine", t("My games"))}
                        {destination("/studio", t("Open Studio"))}
                    </>
                }
            />
        );
    }
    if (methods) {
        return (
            <Choices
                key="methods"
                initialTarget={method}
                expandFrom={expandFrom}
                title={t("Make a game")}
                onStep={(target) => {
                    setMethod(target);
                    onStep(target);
                }}
                onPreview={onPreview}
                options={[
                    {
                        title: "Cloud",
                        outcome: "Edit a sample",
                        description:
                            "Edit a sample scene here. Use Full editor to publish.",
                        target: "cloud",
                        cover: cloudCover,
                    },
                    {
                        title: "Local",
                        outcome: "Copy a prompt",
                        description:
                            "Start a game or open a project with your coding agent.",
                        target: "brief",
                        cover: STARTERS[0].cover,
                    },
                ]}
                links={
                    <>
                        <button
                            className="quiet"
                            type="button"
                            onClick={() => onStep("create")}
                        >
                            <Icon name="back" />
                            {t("Create")}
                        </button>
                        {destination("/games/mine", t("My games"))}
                        {destination("/docs/build-a-game", t("Game docs"))}
                    </>
                }
            />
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
                onClick={() => onStep("back")}
            >
                <Icon name="back" /> {t(maker ? "Make a game" : "Create")}
            </button>
            <h2 id="create-title">{t("Game brief")}</h2>
            <p>{t("Copy a prompt for your coding agent.")}</p>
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
