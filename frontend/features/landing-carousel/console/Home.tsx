import {
    useEffect,
    useMemo,
    useReducer,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import {
    controllerPanelOpen,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import dynamic from "next/dynamic";
import {
    withChunkReload,
    withLocalChunkRetry,
} from "@utils/browser/chunkReload";
import { useCyberTranslation } from "@components/context/I18nContext";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";
import Header from "../components/Header";
import { coverSources, fallbackCover, screenCover } from "../coverSources";
import type { FeedCategory, LandingCard } from "../types";
import type { TemplateGridData } from "../components/TemplateCatalog";
import AvatarStage from "./AvatarStage";
import { createBriefCamera } from "./briefCamera";
import type { PartyMember } from "./PartyFigures";
import type { Outfit } from "./AvatarLooks";
import Screen from "./Screen";
import type { Panel } from "./Panels";
import PanelBoundary from "./PanelBoundary";
import { Footer, Tabs, Tools } from "./Chrome";
import { gameScreen, gameShelf, isGame, templateShelves } from "./catalog";
import {
    Destination,
    isTemplateShelf,
    navigate,
    Navigation,
    Shelf,
    wrap,
} from "./navigation";
import useController from "./useController";
import useFeedback from "./useFeedback";
import CardShelf from "./Shelf";
import { Shell } from "./styles";
import type { HomeChatState } from "./HomeChat";
import type { SocialAlerts, SocialMode } from "./SocialSession";
import type { JumpPhase } from "./useJump";

interface Props {
    panel?: Panel;
    setPanel: (panel?: Panel) => void;
    games: LandingCard[];
    galleryCategory: FeedCategory;
    changeGalleryCategory: (category: FeedCategory) => void;
    staffPicks?: LandingCard[];
    cards: LandingCard[];
    warmLobby: () => void;
    enterLobby: (card?: LandingCard, groupId?: string) => void;
    hosting?: { id: string; games: boolean };
    onPreviewCard?: (id?: string) => void;
    jump?: JumpPhase;
    paused?: boolean;
    returning?: boolean;
    onOutfitChange?: (outfit: Outfit | undefined) => void;
    chat?: HomeChatState;
    closeChat: () => void;
    chatDock?: (element: HTMLDivElement | null) => void;
    social?: "party";
    partyMembers?: readonly PartyMember[];
    openSocial: (mode: SocialMode) => void;
    closeSocial: () => void;
    alerts?: SocialAlerts;
    loading: boolean;
    error: boolean;
    retry: () => void;
    hasMore: boolean;
    loadMore: () => void;
}

const savedKey = "oncyber:console-saved";

function PendingView({
    error,
    retry,
}: {
    error?: Error | null;
    retry?: () => void;
}) {
    const { t } = useCyberTranslation();
    return error ? (
        <button className="joining plain" type="button" onClick={retry}>
            {t("Try again")}
        </button>
    ) : (
        <div className="joining" role="status">
            {t("Loading…")}
        </div>
    );
}

// Templates are optional in Search. Keep a failed chunk local to the
// catalog instead of triggering the app's full-page chunk reload.
const TemplateCatalog = dynamic(
    withLocalChunkRetry(() => import("../components/TemplateCatalog")),
    {
        ssr: false,
        loading: (props) => (props.error ? <PendingView {...props} /> : null),
    }
);

const Create = dynamic(
    withChunkReload(() => import("./Create")),
    {
        ssr: false,
        loading: PendingView,
    }
);
const CatalogGrid = dynamic(
    withChunkReload(() => import("./Panels").then((m) => m.CatalogGrid)),
    {
        ssr: false,
        loading: PendingView,
    }
);
const HomePanel = dynamic(
    withChunkReload(() => import("./Panels").then((m) => m.HomePanel)),
    {
        ssr: false,
        loading: PendingView,
    }
);

export default function Home({
    panel,
    setPanel,
    games,
    cards,
    galleryCategory,
    changeGalleryCategory,
    staffPicks,
    warmLobby,
    enterLobby,
    hosting,
    onPreviewCard,
    jump,
    paused,
    returning,
    onOutfitChange,
    partyMembers = [],
    social,
    chat,
    closeChat,
    chatDock,
    openSocial,
    closeSocial,
    alerts,
    loading,
    error,
    retry,
    hasMore,
    loadMore,
}: Props) {
    const root = useRef<HTMLDivElement>(null);
    const { t } = useCyberTranslation();
    const { muted, toggle, sound, message, notify } = useFeedback();
    const [editing, setEditing] = useState(false);
    const [departing, setDeparting] = useState(false);
    const [gameFocus, setGameFocus] = useState(false);
    const [portrait, setPortrait] = useState("/models/regulars/orange.webp");
    const [preview, setPreview] = useState<string>();
    const [templates, setTemplates] = useState<TemplateGridData>();
    const [saved, setSaved] = useState<string[]>([]);
    const [selected, setSelected] = useState<Partial<Record<Shelf, string>>>(
        {}
    );
    const [found, setFound] = useState<LandingCard[]>([]);
    const shelves = useMemo(
        () => ({
            Games: gameShelf(cards, games),
            Galleries: cards.filter(
                (card) =>
                    !isGame(card) &&
                    (galleryCategory !== "staff" || card.section !== "popular")
            ),
            ...templateShelves(templates?.cards ?? []),
        }),
        [games, cards, galleryCategory, templates]
    );
    const catalogue = [
        ...shelves.Games,
        ...shelves.Galleries,
        ...shelves.Templates,
    ];
    const savedCards = [
        ...new Map(
            [...found, ...catalogue]
                .filter((card) => saved.includes(card.id))
                .map((card) => [card.id, card])
        ).values(),
    ];
    const initial: Navigation["previous"] =
        gamesPreviewEnabled() &&
        (shelves.Games.length || !shelves.Galleries.length)
            ? "Games"
            : "Galleries";
    const [{ view, shelf }, dispatch] = useReducer(navigate, {
        view: "home",
        shelf: initial,
        previous: initial,
    });
    const list = shelves[shelf];
    // A search hit can preview without inserting it into a curated shelf.
    const current =
        list.find((card) => card.id === selected[shelf]) ??
        found.find((card) => card.id === selected[shelf]) ??
        list[0];
    const expanded = view === "grid" && shelf === "Galleries";
    const browsing = view === "home" || expanded;
    const local = useLocalPlayers();
    const localPlayers = local?.session.players ?? [];
    const companions = browsing ? localPlayers.length + partyMembers.length : 0;
    const inTemplates = isTemplateShelf(shelf);
    const showTemplates = inTemplates || view === "saved" || panel === "search";
    const creating =
        view === "create" ||
        view === "game" ||
        view === "brief" ||
        view === "cloud";
    const briefing =
        view === "brief" ||
        (view === "game" && !process.env.NEXT_PUBLIC_GAME_MAKER_HREF);
    const camera = useMemo(
        () => (briefing ? createBriefCamera() : undefined),
        [briefing]
    );
    const tab = creating || inTemplates ? "create" : shelf;
    const tabs: Navigation["previous"][] = gamesPreviewEnabled()
        ? ["Games", "Galleries"]
        : ["Galleries"];
    const sections = [...tabs, "create", "party"] as const;
    const active = social ? "party" : tab;
    function switchTo(target: (typeof sections)[number]) {
        if (target === "party") openSocial("party");
        else {
            if (social) closeSocial();
            go(target === "create" && view === "create" ? "back" : target);
        }
    }
    const chatOpen = !!chat?.open;
    const toggleChat = () => (chatOpen ? closeChat() : openSocial("chat"));
    // The first thing to make stands where the lines would. Its button stays.
    useEffect(() => {
        if (creating) closeChat();
    }, [creating, closeChat]);
    const wide = (card: LandingCard) =>
        screenCover(card) ?? coverSources(card)[0];
    const [cover, ...otherCovers] = current
        ? new Set([wide(current), ...coverSources(current)])
        : [];
    // Games bring a cover made for a large screen. Galleries often don't.
    const pixelated = !!current && !isGame(current);
    // Another list takes a moment. Leave the screen as it is until then.
    const last = useRef<{ src: string; pixelated: boolean }>();
    if (cover) last.current = { src: cover, pixelated };
    const shown =
        creating && preview
            ? { src: preview }
            : cover || loading
            ? last.current
            : undefined;
    // One step either way, one more ahead, and the other shelf.
    const ahead = browsing
        ? [
              ...[1, -1, 2].map(
                  (step) =>
                      list[wrap(list.indexOf(current) + step, list.length)]
              ),
              shelves[shelf === "Games" ? "Galleries" : "Games"][0],
          ].flatMap((card) => (card && card !== current ? [wide(card)] : []))
        : [];
    const ready = inTemplates
        ? !!templates && !templates.loading
        : shelf === "Games" || !loading;
    const action = current?.opening
        ? t("Opening Studio…")
        : inTemplates
        ? t(current?.buildStatus || "Use template")
        : t(shelf === "Games" ? "Play" : "Visit");
    // Search hits, saved items and Studio projects never leave this client.
    const previewId =
        browsing &&
        !inTemplates &&
        !paused &&
        !jump &&
        !departing &&
        !editing &&
        !panel &&
        current &&
        (games.includes(current) || cards.includes(current)) &&
        !current.spaceId &&
        !current.templateStatus
            ? current.id
            : undefined;
    useEffect(() => {
        onPreviewCard?.(previewId);
    }, [previewId, onPreviewCard]);
    const canInvite =
        hosting &&
        previewId &&
        (hosting.games || !isGame(current)) &&
        /^\/(?:spaces\/|mints\/|games\/)?[a-z0-9@_-]{1,128}\/?$/i.test(
            current.href
        ) &&
        /^[a-z0-9@_-]{1,128}$/i.test(current.id);
    const more =
        shelf === "Galleries" && hasMore && !loading ? loadMore : undefined;

    useEffect(() => {
        try {
            const ids = JSON.parse(localStorage.getItem(savedKey));
            if (Array.isArray(ids))
                setSaved(ids.filter((value) => typeof value === "string"));
        } catch {}
    }, []);
    useEffect(() => {
        if (paused || shelf !== "Galleries" || !browsing || error || !more)
            return;
        if (!current || list.indexOf(current) >= list.length - 3) more();
    }, [paused, shelf, browsing, list, current, error, more]);

    function go(next: Destination) {
        setPanel(undefined);
        sound(next === "back" ? "back" : "select");
        dispatch(next);
    }
    function select(card: LandingCard) {
        const next = card.templateStatus
            ? shelf === "Hangouts" &&
              shelves.Hangouts.some((item) => item.id === card.id)
                ? "Hangouts"
                : "Templates"
            : isGame(card)
            ? "Games"
            : "Galleries";
        if (!catalogue.some((item) => item.href === card.href))
            setFound((old) => [
                ...old.filter((item) => item.href !== card.href),
                card,
            ]);
        setSelected((old) => ({ ...old, [next]: card.id }));
        if (!browsing || shelf !== next || panel) {
            go(next);
            focusSelection();
        } else sound("move");
    }
    function focusSelection() {
        requestAnimationFrame(() =>
            root.current
                ?.querySelector<HTMLElement>('[data-tile][aria-pressed="true"]')
                ?.focus({ preventScroll: true })
        );
    }
    function move(delta: number, keepFocus = false) {
        if (!current || !list.length) return;
        const index = list.indexOf(current);
        select(
            list[wrap(index < 0 && delta < 0 ? -1 : index + delta, list.length)]
        );
        if (!keepFocus) focusSelection();
    }
    function save() {
        if (!current) return;
        const remove = saved.includes(current.id);
        if (!remove && !found.some((item) => item.href === current.href))
            setFound((old) => [...old, current]);
        const ids = remove
            ? saved.filter((id) => id !== current.id)
            : [...saved, current.id];
        setSaved(ids);
        sound("select");
        notify(t(remove ? "Removed from saved" : "Added to saved"));
        try {
            localStorage.setItem(savedKey, JSON.stringify(ids));
        } catch {
            notify(t("Saved for this session"));
        }
    }
    function launch() {
        if (!current || current.opening || departing) return;
        if (panel) setPanel(undefined);
        if (inTemplates) {
            if (templates?.opening) return;
            setPanel(undefined);
            templates?.open(current);
        } else
            root.current?.querySelector<HTMLElement>("[data-launch]")?.click();
    }
    function search() {
        setPanel("search");
    }
    function details() {
        if (current) setPanel("details");
    }
    function back() {
        if (expanded) focusSelection();
        go("back");
    }
    const settingsOpen = useSyncExternalStore(
        subscribeControllerSettings,
        controllerPanelOpen,
        () => false
    );
    const inputPaused = !!(
        paused ||
        returning ||
        departing ||
        jump ||
        settingsOpen ||
        local?.prompting
    );
    const { connected, family, hints, setHints, keyboardHints } = useController(
        root,
        {
            paused: inputPaused,
            booting: !!jump,
            editing,
            browsing,
            launch,
            search,
            chat: toggleChat,
            details,
            move,
            back: chatOpen ? closeChat : back,
            cycle: (delta) =>
                switchTo(
                    sections[
                        wrap(sections.indexOf(active) + delta, sections.length)
                    ]
                ),
            sound: () => sound("move"),
        }
    );
    return (
        <Shell
            ref={root}
            data-machine="home-console"
            data-console-input={!inputPaused || undefined}
            data-state={expanded ? "home" : view}
            data-brief={briefing || undefined}
            data-chat={chatOpen ? "open" : undefined}
            data-beside={social || local?.active ? "" : undefined}
            data-companions={Math.min(companions, 4) || undefined}
            data-jump={departing ? "departing" : jump}
            data-editing={editing || undefined}
            data-pad={(connected && hints) || undefined}
        >
            {/* Search can use template names without preloading Studio, polling
                the catalog, or fetching the visitor's private spaces. */}
            {(showTemplates || templates) && (
                <PanelBoundary
                    name="templates"
                    onFailure={() => {
                        setTemplates(undefined);
                        if (inTemplates) {
                            go("create");
                            notify(t("Couldn’t load templates. Try again."));
                        }
                    }}
                >
                    <TemplateCatalog
                        onChange={setTemplates}
                        query=""
                        category="all"
                        active={inTemplates}
                    />
                </PanelBoundary>
            )}
            {(browsing || creating || !!jump) && (
                <>
                    <Screen
                        {...shown}
                        fallbackSrc={otherCovers[0]}
                        placeholder={fallbackCover(current?.id || "oncyber")}
                        ahead={ahead}
                        focus={
                            creating
                                ? undefined
                                : gameScreen(current?.href)?.focus
                        }
                    />
                    <AvatarStage
                        camera={camera}
                        partyMembers={browsing ? partyMembers : undefined}
                        localPlayers={browsing ? localPlayers : undefined}
                        hidden={view === "cloud" && !jump}
                        paused={paused}
                        onOutfitChange={onOutfitChange}
                        gameFocus={
                            view === "create" &&
                            gameFocus &&
                            !jump &&
                            !editing &&
                            !paused
                        }
                        turning={
                            departing ||
                            jump === "turning" ||
                            jump === "arriving"
                        }
                        editing={editing}
                        onEditingChange={setEditing}
                        onPortraitChange={setPortrait}
                        onMessage={notify}
                        onSound={sound}
                    />
                </>
            )}
            <div hidden={editing} className="interface">
                <Header
                    consolePortrait={portrait}
                    onHome={() => go(initial)}
                    menu={
                        <Tabs
                            hints={hints}
                            family={family}
                            tabs={tabs}
                            active={tab}
                            select={switchTo}
                        />
                    }
                    search={
                        <Tools
                            search={search}
                            warm={warmLobby}
                            enter={() => {
                                if (jump) return;
                                if (!browsing) go(shelf);
                                warmLobby();
                                enterLobby(inTemplates ? undefined : current);
                            }}
                        />
                    }
                />
                <main
                    id="worlds"
                    tabIndex={-1}
                    aria-label={t("Explore Oncyber worlds")}
                    data-content=""
                >
                    {creating ? (
                        <Create
                            camera={camera}
                            portrait={portrait}
                            step={view}
                            onStep={go}
                            initialCover={preview}
                            onGameFocus={setGameFocus}
                            onPreview={setPreview}
                            onMessage={notify}
                        />
                    ) : !browsing ? (
                        <CatalogGrid
                            shelf={shelf}
                            saved={view === "saved"}
                            list={view === "saved" ? savedCards : list}
                            select={select}
                            back={back}
                        />
                    ) : current || shelf === "Galleries" ? (
                        <CardShelf
                            key={shelf}
                            shelf={shelf}
                            expanded={expanded}
                            toggleGrid={() => go(expanded ? "back" : "grid")}
                            category={galleryCategory}
                            changeCategory={(category) => {
                                if (category === galleryCategory) return;
                                setSelected((prev) => ({
                                    ...prev,
                                    Galleries: undefined,
                                }));
                                changeGalleryCategory(category);
                                sound("select");
                            }}
                            loading={loading}
                            retry={
                                shelf === "Galleries" && error
                                    ? retry
                                    : undefined
                            }
                            list={list}
                            current={current}
                            select={select}
                            move={move}
                            launch={launch}
                            more={more}
                            back={back}
                        />
                    ) : (
                        <div className="hero empty">
                            <h1 role="status">
                                {t(
                                    !ready
                                        ? "Loading…"
                                        : error && !inTemplates
                                        ? "Couldn’t load worlds."
                                        : shelf === "Games"
                                        ? "No games yet."
                                        : inTemplates
                                        ? "No templates found."
                                        : "No galleries found."
                                )}
                            </h1>
                            {ready && (
                                <button
                                    className="plain more"
                                    onClick={
                                        error && !inTemplates
                                            ? retry
                                            : () => go("create")
                                    }
                                >
                                    {t(
                                        error && !inTemplates
                                            ? "Try again"
                                            : "Create"
                                    )}
                                </button>
                            )}
                        </div>
                    )}
                    {inTemplates && templates?.error && (
                        <p role="alert">{templates.error}</p>
                    )}
                </main>
                <Footer
                    {...{
                        muted,
                        toggle,
                        hints,
                        family,
                        details,
                        launch,
                        back,
                        action,
                    }}
                    setDeparting={setDeparting}
                    inviteParty={
                        canInvite
                            ? () => {
                                  warmLobby();
                                  enterLobby(current, hosting.id);
                              }
                            : undefined
                    }
                    keyboardHints={
                        keyboardHints && !panel && !social && !chatOpen
                    }
                    current={browsing ? current : null}
                    online={partyMembers.length}
                    showBack={creating}
                    chatDock={chatDock}
                    chat={
                        // Once a party is on, or there is someone to answer.
                        chat || alerts?.chat
                            ? {
                                  open: chatOpen,
                                  unread: alerts?.messages ?? 0,
                                  toggle: toggleChat,
                              }
                            : undefined
                    }
                    party={() => switchTo("party")}
                    partyOpen={!!social}
                    invites={alerts?.invites}
                />
            </div>
            {panel && (
                <PanelBoundary
                    key={panel}
                    name={panel}
                    onFailure={() => {
                        setPanel(undefined);
                        notify(t("Couldn’t open this panel. Try again."));
                    }}
                >
                    <HomePanel
                        {...{
                            panel,
                            connected,
                            family,
                            hints,
                            setHints,
                            current,
                            action,
                            launch,
                            save,
                            select,
                            catalogue,
                        }}
                        staffPicks={staffPicks}
                        saved={saved.includes(current?.id)}
                        showSaved={() => go("saved")}
                        close={() => setPanel(undefined)}
                    />
                </PanelBoundary>
            )}
            {jump === "loading" && (
                <div className="joining" role="status">
                    {t("Joining lobby…")}
                </div>
            )}
            {message && (
                <div role="status" className="notice">
                    {message}
                </div>
            )}
        </Shell>
    );
}
