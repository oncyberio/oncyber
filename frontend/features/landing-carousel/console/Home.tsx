import {
    useCallback,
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
import { useHomeFriends } from "./HomeFriends";
import { useGameRatings } from "@features/games/reviews/useGameRatings";
import { useGameActivity } from "@features/games/discovery/useGameActivity";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import {
    useLocalPlayers,
    type Player,
} from "@features/local-players/LocalPlayers";
import { useLobbyPopulation } from "@features/lobby/useLobbyPopulation";
import { usePartyLine, type PartyPerson } from "@features/party/partyLine";
import Header from "../components/Header";
import { coverSources, fallbackCover, screenCover } from "../coverSources";
import type { FeedCategory, LandingCard } from "../types";
import type { TemplateGridData } from "../components/TemplateCatalog";
import type { LobbyMic } from "@features/lobby/useLobbyMic";
import { claimConsoleReturn, loadReturnFigure } from "@utils/consoleGameReturn";
import { useGameEntrance, useWarmGame } from "./useGameEntrance";
import AvatarStage from "./AvatarStage";
import { VoicePills } from "./VoicePills";
import { createBriefCamera } from "./briefCamera";
import {
    faceOf,
    initialOutfit,
    localCharacter,
    type Outfit,
} from "./AvatarLooks";
import Screen from "./Screen";
import type { Panel } from "./Panels";
import PanelBoundary from "./PanelBoundary";
import { Footer, Tabs, Tools } from "./Chrome";
import { gameScreen, gameShelf, isGame, templateShelves } from "./catalog";
import Hint, { HintProvider } from "./Hint";
import { homeAction, playersHere } from "./homeAction";
import { useHomePerformance } from "./homePerformance";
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
import { useShelfOrder } from "./shelfOrder";
import { Shell } from "./styles";
import type { HomeChatState } from "./HomeChat";
import type { SeatedPerson } from "./PlayerSeats";
import type { SocialAlerts, SocialMode } from "./SocialSession";
import type { JumpPhase } from "./useJump";
import { usePartyActions } from "./usePartyActions";
import { rumble } from "../../../../games/runtime/src/rumble";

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
    mic?: LobbyMic;
    connectMic?: () => void;
    chatDock?: (element: HTMLDivElement | null) => void;
    social?: "party";
    /** How many people in the lobby could be invited, once it says so. */
    invitable?: number;
    /** The chat, on one conversation, or the Party page, on one person. */
    openSocial: (mode: SocialMode, on?: string) => void;
    closeSocial: () => void;
    alerts?: SocialAlerts;
    loading: boolean;
    error: boolean;
    retry: () => void;
    hasMore: boolean;
    loadMore: () => void;
}

const savedKey = "oncyber:console-saved";
const nobody: readonly PartyPerson[] = [];
const noPlayers: readonly Player[] = [];
/** The party's pages leave by themselves (partyLine.ts). When this one is
 * still here after a while, its button can be pressed again. */
const LEAVING_MS = 8000;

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
    invitable,
    social,
    chat,
    closeChat,
    chatDock,
    mic,
    connectMic,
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
    const { muted, toggle, sound, message, notify, savedNotice } =
        useFeedback();
    const [wake, setWake] = useState(false);
    useEffect(() => {
        if (!wake) return;
        if (paused || (mic && !mic.busy)) {
            setWake(false);
            if (!paused && mic && !mic.live) mic.toggle();
            return;
        }
        const timer = setTimeout(() => setWake(false), 8000);
        return () => clearTimeout(timer);
    }, [wake, mic, paused]);
    useEffect(() => {
        if (mic?.error) notify(t(mic.error));
    }, [mic?.error]);
    const [editing, setEditing] = useState(false);
    const [editProfile, setEditProfile] = useState(false);
    const [arrival, setArrival] = useState<string>();
    const [departing, setDeparting] = useState(false);
    const [gameFocus, setGameFocus] = useState(false);
    const [portrait, setPortrait] = useState("/models/regulars/orange.webp");
    const homeFriends = useHomeFriends();
    const seatPortrait = homeFriends?.photo || portrait;
    const [outfit, setOutfit] = useState<Outfit>();
    useGameEntrance(root, !paused && !jump, setDeparting, outfit?.character);
    const rememberOutfit = useCallback(
        (next: Outfit | undefined) => {
            setOutfit(next);
            onOutfitChange?.(next);
        },
        [onOutfitChange]
    );
    const [preview, setPreview] = useState<string>();
    const [templates, setTemplates] = useState<TemplateGridData>();
    const [saved, setSaved] = useState<string[]>([]);
    const [selected, setSelected] = useState<Partial<Record<Shelf, string>>>(
        {}
    );
    const [found, setFound] = useState<LandingCard[]>([]);
    const local = useLocalPlayers();
    const localPlayers = local?.session.players ?? noPlayers;
    const line = usePartyLine();
    // A lobby without parties shows none, and offers its public link instead.
    const party = line?.supported ? line : null;
    const members = party?.view?.members ?? nobody;
    const friends = members.filter((person) => !person.self).length;
    /** Whoever would play now, as they sit in a game's seats. */
    const people = useMemo<SeatedPerson[]>(() => {
        const host = (outfit ?? initialOutfit).character;
        return [
            { id: "me", name: t("You"), portrait: seatPortrait },
            ...localPlayers.map(({ controller, name, characterId }, seat) => ({
                id: "local-" + controller,
                name,
                portrait: localCharacter(host, seat, characterId).image,
            })),
            ...members
                .filter((person) => !person.self)
                .map((person) => ({
                    id: person.id,
                    name: person.name,
                    portrait: faceOf(person),
                })),
        ];
    }, [t, seatPortrait, outfit, localPlayers, members]);
    const { ask, waiting, failure, forget } = usePartyActions(party);
    const curated = useMemo(() => gameShelf(cards, games), [cards, games]);
    const galleries = useMemo(
        () =>
            cards.filter(
                (card) =>
                    !isGame(card) &&
                    (galleryCategory !== "staff" || card.section !== "popular")
            ),
        [cards, galleryCategory]
    );
    const initial: Navigation["previous"] =
        gamesPreviewEnabled() && (curated.length || !galleries.length)
            ? "Games"
            : "Galleries";
    const [{ view, shelf }, dispatch] = useReducer(navigate, {
        view: "home",
        shelf: initial,
        previous: initial,
    });
    useEffect(() => {
        if (paused || jump) return;
        let cancelled = false;
        let trip: ReturnType<typeof claimConsoleReturn>;
        // Allow Strict Mode's discarded mount to go away before taking ownership.
        void Promise.resolve().then(() => {
            if (cancelled) return;
            trip = claimConsoleReturn();
            if (!trip) return;
            setArrival(trip.game);
            const done = () => {
                trip.finish();
                if (!cancelled) setArrival(undefined);
            };
            void loadReturnFigure()
                .then((module) => {
                    if (!module || cancelled || !root.current) return done();
                    module.landReturnFigure(trip.overlay, root.current, done);
                })
                .catch(done);
        });
        return () => {
            cancelled = true;
            if (trip) {
                trip.finish();
                setArrival(undefined);
            }
        };
    }, [paused, jump]);
    useEffect(() => {
        if (!arrival || !gamesPreviewEnabled()) return;
        const game = curated.find((card) => card.href === "/games/" + arrival);
        if (!game) return;
        setSelected((old) =>
            old.Games === game.id ? old : { ...old, Games: game.id }
        );
        if (shelf !== "Games") dispatch("Games");
    }, [arrival, curated, shelf]);
    // Follow changes to the leader's public game, never a link or a
    // launch request. A local browse is left alone until the next change.
    const sharedGame =
        party?.status === "connected" && !party.view?.leader
            ? party.view?.previewCardId
            : undefined;
    const watching =
        !!sharedGame &&
        !paused &&
        !jump &&
        !departing &&
        !editing &&
        !panel &&
        !arrival &&
        view === "home" &&
        shelf === "Games";
    const suggested =
        watching &&
        curated.find(
            (card) =>
                card.id === sharedGame && !card.spaceId && !card.templateStatus
        );
    const sharedId = suggested?.id;
    useEffect(() => {
        if (sharedId)
            setSelected((old) =>
                old.Games === sharedId ? old : { ...old, Games: sharedId }
            );
    }, [sharedId, party?.view?.id]);
    const expanded = view === "grid" && shelf === "Galleries";
    const browsing = view === "home" || expanded;
    const activity = useGameActivity(
        browsing && shelf === "Games" && !paused && !jump
    );
    const { ratings, updateRating } = useGameRatings(
        curated.length > 0 && gamesPreviewEnabled()
    );
    const [held, setHeld] = useState(false);
    const ranked = useShelfOrder(curated, {
        partySize: playersHere(party, localPlayers.length),
        activity,
        held,
        touched: !!selected.Games,
    });
    const shelves = useMemo(
        () => ({
            Games: ranked,
            Galleries: galleries,
            ...templateShelves(templates?.cards ?? []),
        }),
        [ranked, galleries, templates]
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
    const list = shelves[shelf];
    // The game that is on the page stays there when others move past it.
    const onPage = useRef<string>();
    // A search hit can preview without inserting it into a curated shelf.
    const current =
        list.find((card) => card.id === selected[shelf]) ??
        found.find((card) => card.id === selected[shelf]) ??
        ((shelf === "Games" &&
            list.find((card) => card.id === onPage.current)) ||
            list[0]);
    useEffect(() => {
        if (shelf === "Games") onPage.current = current?.id;
    });
    // What failed for one game says nothing about the next.
    useEffect(() => forget(), [current?.id]);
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
    // Wait for the requested shelf to render, even when reselecting the
    // active tab. A late gallery response mustn't pull focus off a filter.
    const focusFromTab = useRef<Element | null>(null);
    useEffect(() => {
        const from = focusFromTab.current;
        if (!from) return;
        focusFromTab.current = null;
        if (from !== document.activeElement || view !== "home" || panel) return;
        const tile = root.current?.querySelector<HTMLElement>(
            '[data-tile][tabindex="0"]'
        );
        if (tile) tile.focus({ preventScroll: true });
        else if (loading) focusFromTab.current = from;
    });
    function switchTo(target: (typeof sections)[number]) {
        focusFromTab.current =
            target === "Games" || target === "Galleries"
                ? document.activeElement
                : null;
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
    // Search hits, saved items and Studio projects never leave this client.
    const shared =
        browsing &&
        !inTemplates &&
        current &&
        (games.includes(current) || cards.includes(current)) &&
        !current.spaceId &&
        !current.templateStatus;
    const previewId =
        shared && !paused && !jump && !departing && !editing && !panel
            ? current.id
            : undefined;
    useWarmGame(
        root,
        previewId && current && isGame(current) ? current.href : undefined
    );
    useEffect(() => {
        onPreviewCard?.(previewId);
    }, [previewId, onPreviewCard]);
    const canInvite =
        hosting &&
        shared &&
        (hosting.games || !isGame(current)) &&
        /^\/(?:spaces\/|mints\/|games\/)?[a-z0-9@_-]{1,128}\/?$/i.test(
            current.href
        ) &&
        /^[a-z0-9@_-]{1,128}$/i.test(current.id);
    const plan =
        current && !inTemplates
            ? homeAction(current, {
                  party,
                  local: localPlayers.length,
                  trip: !!canInvite,
              })
            : undefined;
    const [leaving, setLeaving] = useState(false);
    const starting = leaving || waiting("play");
    const action = current?.opening
        ? t("Opening Studio…")
        : !plan
        ? t(current?.buildStatus || "Use template")
        : starting
        ? t("Starting…")
        : t(plan.label, { title: plan.title });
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

    useEffect(() => {
        if (!leaving) return;
        const timer = setTimeout(() => setLeaving(false), LEAVING_MS);
        return () => clearTimeout(timer);
    }, [leaving]);
    useHomePerformance(root, !paused);

    function travel(pad = pressing.current) {
        if (pad && pad.connected !== false)
            void rumble({ ms: 110, weak: 0.36, strong: 0.24 }, { pad });
    }
    async function bring() {
        const pad = pressing.current;
        const { destination } = plan;
        const going = await ask(
            "play",
            (line) => line.play(destination),
            t("Couldn’t take your party there. Try again.")
        );
        if (going && pad) travel(pad);
        setLeaving(going);
    }
    function trip() {
        warmLobby();
        enterLobby(current, hosting.id);
        travel();
    }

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
        const next =
            list[
                wrap(index < 0 && delta < 0 ? -1 : index + delta, list.length)
            ];
        if (shelf === "Galleries" && next.id !== current.id && pressing.current)
            void rumble("tap", { pad: pressing.current });
        select(next);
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
        arrival ||
        departing ||
        jump ||
        settingsOpen ||
        local?.prompting
    );
    const { connected, pressing, family, hints, keyboard, setHints } =
        useController(root, {
            paused: inputPaused,
            booting: !!jump,
            editing,
            browsing,
            launch,
            search,
            chat: toggleChat,
            party: () => openSocial("party"),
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
        });
    // The + on the floor, while there is a place left to fill.
    // Where the lobby has no parties the + still brings people: its panel then
    // has the lobby's own link.
    const open = browsing && !!line && members.length < line.limit && !paused;
    const around = useLobbyPopulation(open && invitable === undefined && !jump);
    const invite = open
        ? {
              count: invitable ?? around ?? undefined,
              hint: <Hint name="party" />,
              open: () => openSocial("party"),
          }
        : undefined;
    const controller = connected && hints ? family : undefined;
    const device = useMemo(
        () => ({ controller, keyboard }),
        [controller, keyboard]
    );
    const page = (
        <Shell
            ref={root}
            data-machine="home-console"
            data-console-input={!inputPaused || undefined}
            data-state={expanded ? "home" : view}
            data-brief={briefing || undefined}
            data-chat={chatOpen ? "open" : undefined}
            data-beside={social || local?.active ? "" : undefined}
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
                        party={browsing ? members : undefined}
                        localPlayers={browsing ? localPlayers : undefined}
                        expanded={expanded}
                        invite={invite}
                        onPerson={(id) => openSocial("party", id)}
                        hidden={view === "cloud" && !jump}
                        paused={paused}
                        onOutfitChange={rememberOutfit}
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
                        onEditProfile={() => setEditProfile(true)}
                        onPortraitChange={setPortrait}
                        onMessage={notify}
                        confirmation={savedNotice ? message : undefined}
                        onSound={sound}
                    />
                </>
            )}
            <div hidden={editing} className="interface">
                <Header
                    authRequest={homeFriends?.authRequest}
                    consolePortrait={portrait}
                    profileEditor={
                        editProfile ? () => setEditProfile(false) : undefined
                    }
                    onHome={() => go(initial)}
                    menu={<Tabs tabs={tabs} active={tab} select={switchTo} />}
                    search={<Tools search={search} />}
                />
                {browsing && members.length > 0 && (
                    <VoicePills members={members} portrait={seatPortrait} />
                )}
                <main
                    id="worlds"
                    tabIndex={-1}
                    aria-label={t("Explore Oncyber worlds")}
                    data-content=""
                >
                    {creating ? (
                        <Create
                            outfit={outfit}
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
                                if (pressing.current)
                                    void rumble("tap", {
                                        pad: pressing.current,
                                    });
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
                            activity={activity}
                            ratings={ratings}
                            people={people}
                            invite={
                                line && members.length < line.limit
                                    ? () => openSocial("party")
                                    : undefined
                            }
                            onHold={setHeld}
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
                        details,
                        launch,
                        back,
                        action,
                        plan,
                        starting,
                        bring,
                        trip,
                        failure,
                    }}
                    setDeparting={setDeparting}
                    onTravel={travel}
                    setReady={(ready) =>
                        void ask("ready", (line) => line.setReady(ready))
                    }
                    readying={waiting("ready")}
                    current={browsing ? current : null}
                    showBack={creating}
                    chatDock={chatDock}
                    mic={
                        mic ??
                        (connectMic
                            ? {
                                  live: false,
                                  pressed: false,
                                  busy: wake,
                                  label: wake
                                      ? "Connecting voice…"
                                      : "Enable lobby microphone",
                                  error: "",
                                  toggle: () => {
                                      setWake(true);
                                      connectMic();
                                  },
                              }
                            : undefined)
                    }
                    chat={{
                        open: chatOpen,
                        unread: alerts?.messages ?? 0,
                        presence:
                            alerts?.presence ??
                            (invitable === undefined && around > 1
                                ? { count: around, faces: [] }
                                : undefined),
                        toggle: toggleChat,
                    }}
                    party={() => switchTo("party")}
                    partyOpen={!!social}
                    inParty={!!party?.view}
                    friends={friends}
                    invites={
                        (party?.invites.length ?? 0) + (alerts?.trips ?? 0)
                    }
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
                            activity,
                        }}
                        staffPicks={staffPicks}
                        updateRating={updateRating}
                        signIn={homeFriends?.signIn}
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
            {message && !savedNotice && (
                <div role="status" className="notice">
                    {message}
                </div>
            )}
        </Shell>
    );
    return <HintProvider value={device}>{page}</HintProvider>;
}
