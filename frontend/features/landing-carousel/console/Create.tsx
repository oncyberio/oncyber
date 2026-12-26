import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import dynamic from "next/dynamic";
import PanelBoundary from "./PanelBoundary";
import MakerIcons from "./MakerIcons";
import { useCyberTranslation } from "@components/context/I18nContext";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { CYBER_WAREHOUSE_COVER } from "@utils/destinationCover";
import GameBrief from "./GameBrief";
import type { Outfit } from "./AvatarLooks";
import type { BriefCamera } from "./briefCamera";
import Icon from "../components/Icon";
import type { Destination } from "./navigation";
import { CloudFrame, ChoiceStage } from "./CreateStyles";

const CloudEditor = dynamic(() => import("./CloudEditor"), { ssr: false });
const cloudCover = "/console-home/empty-grid.webp";

interface Props {
    outfit?: Outfit;
    camera?: BriefCamera;
    portrait?: string;
    step: "create" | "game" | "brief" | "cloud";
    onStep: (target: Destination) => void;
    initialCover?: string;
    onPreview: (cover: string) => void;
    onMessage: (message: string) => void;
    onGameFocus?(focused: boolean): void;
}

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
    thumbnail?: string;
    target: Destination;
};

function Choices({
    options,
    title,
    links,
    expandFrom,
    initialTarget,
    exiting,
    onStep,
    onPreview,
    onGameFocus,
}: Pick<Props, "onPreview" | "onStep" | "onGameFocus"> & {
    initialTarget?: Destination;
    exiting?: BriefCamera;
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
        if (exiting) return;
        row.current
            ?.querySelector<HTMLElement>(".choice[data-preview]")
            ?.focus({ preventScroll: true });
    }, [exiting]);
    useEffect(() => onPreview(current.cover), [current.cover, onPreview]);
    useLayoutEffect(() => {
        if (!exiting) return;
        const section = exiting.choices.current;
        if (section?.contains(document.activeElement))
            (document.activeElement as HTMLElement).blur();
        section?.setAttribute("inert", "");
        return () => {
            section?.removeAttribute("inert");
            section?.style.removeProperty("opacity");
        };
    }, [exiting]);
    useEffect(() => {
        if (current.target !== "game" || !onGameFocus) return;
        onGameFocus(true);
        return () => onGameFocus(false);
    }, [current.target, onGameFocus]);

    return (
        <ChoiceStage ref={exiting?.choices} aria-labelledby="create-title">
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
                        "data-game": option.target === "game" || undefined,
                        onFocus: () => setSelected(option.target),
                        onPointerEnter: (event: React.PointerEvent) => {
                            if (event.pointerType === "mouse")
                                setSelected(option.target);
                        },
                    };
                    const content = (
                        <>
                            <img
                                draggable={false}
                                src={option.thumbnail ?? option.cover}
                                alt=""
                            />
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
    outfit,
    camera,
    portrait,
    step,
    onStep,
    initialCover,
    onPreview,
    onMessage,
    onGameFocus,
}: Props) {
    const { t } = useCyberTranslation();
    const games = gamesPreviewEnabled();
    const [method, setMethod] = useState<Destination>("cloud");
    const expandFrom = useRef<DOMRect>();
    const frame = useRef<HTMLElement>(null);
    const maker = process.env.NEXT_PUBLIC_GAME_MAKER_HREF;
    const [leaving, setLeaving] = useState(false);
    const finishFade = useCallback(() => setLeaving(false), []);
    const exiting = leaving ? camera : undefined;
    const menu = step === "create" || !games || (exiting && !maker);
    const methods = (step === "game" || exiting) && !!maker;
    function choose(target: Destination) {
        setLeaving(target === "brief" || (target === "game" && !maker));
        onStep(target);
    }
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
                    <CloudEditor
                        outfit={outfit}
                        maker={maker}
                        back={() => onStep("back")}
                    />
                </PanelBoundary>
            </CloudFrame>
        );

    let choices: React.ReactNode;
    if (menu) {
        const options: Choice[] = [
            {
                title: "Hangout",
                outcome: "Meet friends",
                description:
                    "Choose a space for friends and make it yours in Studio.",
                cover: "/landing-build/space-pod-1280.webp",
                target: "Hangouts",
            },
            {
                title: "Gallery",
                outcome: "Show art",
                description: "Choose a gallery and hang your art in Studio.",
                cover: CYBER_WAREHOUSE_COVER,
                target: "Templates",
            },
        ];
        if (games)
            options.unshift({
                title: "Game",
                outcome: maker ? "Edit or code" : "Code a game",
                description: maker
                    ? "Edit a world or build with a coding agent."
                    : "Start fresh or bring your own game.",
                cover: "/console-home/game-stage.webp",
                thumbnail: "/console-home/game-jump.webp",
                target: "game",
            });
        choices = (
            <Choices
                key="create"
                exiting={exiting}
                onGameFocus={exiting ? undefined : onGameFocus}
                initialTarget={
                    options.find((option) => option.cover === initialCover)
                        ?.target
                }
                title={t("What will you make?")}
                options={options}
                onStep={choose}
                onPreview={onPreview}
                links={
                    <>
                        {games && destination("/games/mine", t("My games"))}
                        {destination("/studio", t("Open Studio"))}
                    </>
                }
            />
        );
    } else if (methods) {
        choices = (
            <Choices
                key="methods"
                exiting={exiting}
                initialTarget={method}
                expandFrom={expandFrom}
                title={t("Make a game")}
                onStep={(target) => {
                    setMethod(target);
                    choose(target);
                }}
                onPreview={onPreview}
                options={[
                    {
                        title: "Cloud",
                        outcome: "Edit a world",
                        description:
                            "Build on the Oncyber grid. Use Full editor to publish.",
                        target: "cloud",
                        cover: cloudCover,
                    },
                    {
                        title: "Local",
                        outcome: "Copy a prompt",
                        description:
                            "Start a game or open a project with your coding agent.",
                        target: "brief",
                        cover: "/landing-build/blank-canvas-1280.webp",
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

    return (
        <>
            {choices}
            {games && (
                <GameBrief
                    active={!choices || !!exiting}
                    outfit={outfit}
                    camera={camera}
                    portrait={portrait}
                    onMessage={onMessage}
                    onDark={finishFade}
                />
            )}
        </>
    );
}
