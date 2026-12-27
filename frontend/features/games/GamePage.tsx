import { claimPad } from "@features/controller/pagePad";
import { playArrival } from "@features/controller/travelHaptics";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import styled from "styled-components";
import { nodeEnv } from "@env";
import stand from "./commerce/lemonade.json";
import { SocialCheckout } from "./commerce/social/SocialCheckout";
import { SocialRoom } from "./commerce/social/bridge";
import { catalogFor } from "./commerce/social/catalog";
import type { Visit } from "./commerce/social/visit";
import { MainnetCheckout } from "./commerce/mainnet/MainnetCheckout";
import type { BirdVisit } from "./commerce/mainnet/visit";
import { isLunaBirdsFrame } from "./lunaBirdsRelease";
import type { WalletActivity } from "./commerce/mainnet/WalletActivity";
import { BranchCheckout } from "./commerce/mainnet/BranchCheckout";
import { previewOrigin } from "./commerce/mainnet/checkoutChannel";
import {
    ORIGIN as TEMPO_ORIGIN,
    previewSigner,
} from "./commerce/mainnet/terms";
import { WorldCheckout } from "./commerce/WorldCheckout";
import { fromFrame } from "../frame/frameOrigin";
import {
    CONTENT_PERMISSIONS,
    CONTENT_SANDBOX,
} from "@features/content-host/security";
import { UserContext } from "@components/context/UserContext";
import { useRouter } from "next/router";
import { goToExperience } from "@utils/experienceNavigation";
import TravelChoiceNotice from "@features/social/TravelChoice";
import TravelAllNotice, {
    useTravelAll,
} from "@features/social/TravelAllNotice";
import {
    TRAVEL_ALL_COMMAND,
    readTravelAll,
    travelAllCommand,
} from "@features/social/travelAll";
import {
    failLobbyDestination,
    isLobbyDestination,
    lobbyDestinationPrepared,
    registerLobbyDestinationEntry,
    requestLobbyDestinationBack,
    waitForLobbyDestinationEntry,
} from "@utils/lobbyDestinationBridge";
import {
    readVisitorIdentity as readGameIdentity,
    type VisitorIdentity as GameIdentity,
} from "../frame/gameIdentity";
import { parkIdentity, rememberParkOutfit } from "./parkAvatar";
import { accountIdentity } from "../frame/accountIdentity";
import {
    GameRoom,
    voiceAreaName,
    type GamePose,
    type GameRoomState,
} from "./room/gameRoom";
import type { GameEntry } from "./catalog";
import { useGameCredits } from "./interface/GameCreditsPanel";
import { readGameMenu, type GameMenuItem } from "./contract/gameMenu";
import {
    readGameSettings,
    type GameSetting,
    type GameSettingValue,
} from "./contract/gameSettings";
import { isGamePhoto, photoRequest } from "./interface/gamePhoto";
import { useGameDockPanels } from "./interface/useGameDockPanels";
import {
    committedFrame,
    frameBase,
    LOCAL_RELEASES_PATH,
    type GameFrame,
} from "./publish/gameRelease";
import {
    developmentParty,
    gameParty,
    partyRoomLabel,
    type GameParty,
} from "./room/gameParty";
import { readLobbyGroupCohort } from "@utils/lobbyGroupContext";
import {
    contractNotice,
    contractSupport,
    enterMessage,
    gameMessageTypes,
    gameName as nameForGame,
    gameTrip,
    readGameDeclaration,
    readGameMessage,
    tripKey,
    type GameDialect,
    type GameRoomMember,
} from "./contract/gameContract";
import { useWorkerTalk } from "./townsfolk/WorkerTalk";
import { VisitorSpeech } from "./social/VisitorSpeech";
import LobbySummonNotice from "@features/lobby/LobbySummonNotice";
import { useParkTravel } from "./room/useParkTravel";
import { PARK } from "./townsfolk/parkCast";
import postcard from "./commerce/moments/preview.json";
import { previewSite, shopSite } from "./commerce/moments/previewSite";
import {
    LUNA_TURN_DELAY_MS,
    LUNA_TURN_ON,
    lunaArrivalAvatar,
    lunaPickerHides,
} from "./lunaAvatars";
import { AVATAR_KIND, avatarMessage } from "@features/avatar-picker/pageAvatar";
import { useGameSocial } from "./social/useGameSocial";
import { CHAT_TEXT_MAX } from "./social/gameSocial";
import ExperienceShell from "@features/content-host/ExperienceShell";
import { phoneDockStyles } from "@features/content-host/phoneDock";
import { nativePhoneControlsQuery } from "@features/content-host/experienceChrome";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import { WorldStars } from "@features/worlds/WorldStars";
import {
    GAME_CHAT_ATTRIBUTE,
    GAME_MENU_KEY,
    GAME_MIC_KEY,
} from "./contract/gameInput";
import GameInputLayer from "./interface/GameInputLayer";
import { bridgeGameSafeArea } from "./contract/safeArea";
import { useGameDeparture } from "./room/useGameDeparture";
import { useLocalPlayers } from "./room/useLocalPlayers";
import { readLocalPacket } from "./room/localParty";
import { useBirdLandings } from "./birdwatch/useBirdLandings";
import {
    createGameScenes,
    sceneExitLabel,
    type GameScene,
} from "./room/gameScene";
import { pendingWorldTravel } from "@utils/nativeWorldTravel";
import { claimWorldArrival } from "./room/worldArrival";
import { readPartyLeave } from "./room/gamePartyLeave";
import { matchConfig, unsaidTableRoute } from "./room/matchConfig";
import { edgeClock } from "./room/edgeClock";
import { MatchBridge, matchSeatKey, type PageRoster } from "./room/gameMatch";
import { TablesBridge, tableActivity } from "./room/gameTables";
import { useGameResults } from "./results/useGameResults";
import { useAfterMatch } from "./results/useAfterMatch";
import { asksForMatch } from "./discovery/rankGames";
import SearchPill from "./interface/SearchPill";
import { releaseAssetResponder } from "./loading/releaseAssets";
import { watchGameStartup } from "./loading/watchGameStartup";
import { useGameLoading } from "./loading/GameLoadingCover";
import {
    gamePauseHeld,
    holdGamePause,
    useGamePause,
} from "./contract/gamePause";
import { useGameAudio } from "./interface/GameSound";
import { soundStore } from "./contract/gameAudio";
import { toggleSound } from "@features/sound/soundKey";
import { MOTION_OFFER, useGameMotion } from "./motion/useGameMotion";
import { attachSavedData, signedInAccount } from "./saved/savedDataBridge";
import { createRemoteSavedStore } from "./saved/savedDataRemote";
import { usePartyLine } from "@features/party/partyLine";
import { usePartyVoice } from "@features/party/partyVoice";
import {
    joinedParty,
    rememberGameParty,
    travellingParty,
} from "./room/gamePartyJoin";
import { useGameHealth } from "./health/gameHealth";
import type { GameUsage } from "./health/gameUsage";
import { useTransportHealth } from "./health/useTransportHealth";
import { fieldHealthGame } from "./health/previewHealth";
import { useGameAvatar } from "./interface/useGameAvatar";
import { useGameLive, type LiveMode } from "./live/useGameLive";
import { useGameMedia } from "./media/useGameMedia";
import {
    MovementHint,
    movementHints,
    type MovementMode,
} from "./interface/MovementHint";
import { gameChrome } from "./interface/gameChrome";
import { ActionButton, GameNotice } from "./interface/gameControls";

const BirdCheckout = dynamic(
    () => import("./birdwatch/BirdCheckout").then((m) => m.BirdCheckout),
    { ssr: false }
);
const PhotoCheckout = dynamic(
    () =>
        import("./commerce/photos/PhotoCheckout").then((m) => m.PhotoCheckout),
    { ssr: false }
);
const PEER_INTERVAL = 100;
/** How long "a moderator removed you" stays up before leaving. */
const REMOVED_NOTICE_MS = 2500;

// Per-page guest id: duplicate ids evict each other's sessions in the room.
let guestId: string;
const getGuestId = () =>
    (guestId ||= `guest-${
        globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)
    }`);

function readPose(value: any): GamePose | null {
    const pose = {
        x: value?.x,
        y: value?.y,
        z: value?.z,
        h: value?.h,
        a: value?.a,
    };
    if (!Object.values(pose).every(Number.isFinite)) return null;
    if (
        Math.abs(pose.x) > 1e5 ||
        Math.abs(pose.z) > 1e5 ||
        Math.abs(pose.y) > 1e4
    )
        return null;
    return { ...pose, a: Math.max(0, Math.min(31, Math.round(pose.a))) };
}

/**
 * A game from public/game-builds/<id> in a sandboxed frame. The page owns identity,
 * the shared room, voice and the game's saved values; the game renders
 * everything, avatars included. Messages are `oncyber:game:<kind>` on both
 * sides (docs/games/contract.md; every kind is listed in
 * games/runtime/messages.json); a build from before that still says
 * `<id>:<kind>` and is answered the same way.
 */
export default function GamePage({
    game,
    frame: gameFrame,
    liveMode = "auto",
}: {
    game: GameEntry;
    liveMode?: LiveMode;
    /** Where the frame loads from; the committed build when not given. */
    frame?: GameFrame;
}) {
    const { id: GAME, room: sharedRoom, title: gameName, crowdLabel } = game;
    const preview = gameFrame?.preview;
    // Only the server-selected live release can offer its published cast.
    // The park keeps its own attendants, including on its branch builds.
    const npcCast =
        GAME !== PARK &&
        game.registered &&
        gameFrame?.source === "hosted" &&
        preview === undefined &&
        gameFrame.release &&
        gameFrame.src ===
            `${LOCAL_RELEASES_PATH}/${GAME}/${gameFrame.release}/index.html` &&
        gameFrame.npcCast?.npcs.length
            ? gameFrame.npcCast
            : undefined;
    const hasWorkers = GAME === PARK || !!npcCast;
    const branchRoom =
        gameFrame?.source === "branch" ? gameFrame.branchRoom : undefined;
    const isolated = !!preview || !!branchRoom;
    // A branch build keeps its saves in this browser, under the branch's
    // name so the next build of the branch reads them.
    const savedNamespace = branchRoom
        ? gameFrame?.savedNamespace ?? branchRoom
        : undefined;
    const title = `${game.title} · ${game.tagline}`;
    const {
        userData,
        user,
        authenticated,
        isAnonymous,
        isSignedIn,
        walletConnection,
        defaultWallet,
        linkedWallets,
        token,
    } = useContext(UserContext);
    const fundingProfile = {
        connection: walletConnection,
        defaultWallet,
        linkedWallets,
    };
    const profile = useRef({
        userData,
        user,
        authenticated,
        isAnonymous,
        token,
    });
    profile.current = { userData, user, authenticated, isAnonymous, token };
    const router = useRouter();
    // A moderator can take everyone in the room to another world.
    const travelAll = useTravelAll((destination) =>
        goToExperience(destination.href, (href) => router.push(href))
    );
    const offerTravel = useRef(travelAll.offer);
    offerTravel.current = travelAll.offer;
    const frame = useRef<HTMLIFrameElement>(null);
    const documentGeneration = useRef(0);
    const cancelPhoto = useRef<(() => void) | null>(null);
    const accountId = signedInAccount(profile.current);
    const [menuItems, setMenuItems] = useState<GameMenuItem[]>([]);
    // What the game lets a visitor set, shown under Settings in More.
    const [gameSettings, setGameSettings] = useState<GameSetting[]>([]);
    // The page's shortcuts this game hands over: only those get a label.
    const [hands, setHands] = useState<readonly string[]>([]);
    const [ready, setReady] = useState(false);
    const [movement, setMovement] = useState<MovementMode | null>(null);
    const [error, setError] = useState("");
    // The game reads the controller itself; the page keeps Start.
    useEffect(() => claimPad({ game: true }), []);
    const [stalled, setStalled] = useState(false);
    const [identity, setIdentity] = useState<GameIdentity | null>(null);
    // A party that travelled here together plays in a room of its own,
    // with the relay on so its members can run matches between them.
    const travelling = usePartyLine()?.view;
    const partyMic = usePartyVoice();
    // A private channel must never leave a second, public sender running.
    const [party, setParty] = useState<GameParty | null>(null);
    const partyRef = useRef<GameParty | null>(null);
    // A game with no room of its own still has one for chat and voice; the
    // game hears nothing of who is in it.
    const roomLabel = preview
        ? null
        : party
        ? partyRoomLabel(branchRoom ?? GAME, party.id)
        : sharedRoom ?? game.socialRoom ?? null;
    // An experience that is one place for everyone (`together`) hears who
    // is in its social room too, so visitors outside a party see each other.
    const playsInRoom = !!(party || sharedRoom || game.together);
    const relay = party ? true : game.relay;
    const [room, setRoom] = useState<GameRoom | null>(null);
    const [roomState, setRoomState] = useState<GameRoomState | null>(null);
    const [displacedVisit, setDisplacedVisit] = useState<string | null>(null);
    const visitId = JSON.stringify([roomLabel, accountId]);
    const replaced = displacedVisit === visitId;
    const hasSession = !!(accountId && token);
    // The frame's origin is opaque, so no target origin can name it; the
    // message goes to this frame's window only, and carries public fields.
    // The form the game greeted with; until then both forms go out.
    const dialect = useRef<GameDialect | null>(null);
    // The match protocol its runtime speaks; known before the room is joined.
    const matchProtocol = useRef(0);
    // The one way out to the game. A message typed `<id>:<kind>` (how the
    // page's helpers name kinds) goes out in the form the game speaks, so a
    // contract game only ever hears `oncyber:game:<kind>`.
    const send = useRef((message: object, reply?: MessagePort) => {
        const target = frame.current?.contentWindow;
        if (!target) return;
        const kind = readGameMessage((message as any)?.type, GAME)?.kind;
        if (!kind) return target.postMessage(message, "*");
        for (const type of gameMessageTypes(GAME, kind, dialect.current)) {
            if (reply && dialect.current === "contract")
                target.postMessage({ ...message, type }, "*", [reply]);
            else target.postMessage({ ...message, type }, "*");
        }
    });
    const postGame = useRef((kind: string, data: object = {}) =>
        send.current({ type: `${GAME}:${kind}`, ...data })
    );
    const kindOf = (event: MessageEvent) =>
        readGameMessage(event.data?.type, GAME)?.kind;
    // The party as the game sees it: the lobby's members plus the party
    // room's facts (the visitor's room id, who has arrived, and the room's
    // roster: arrival order, the host, seats, who dropped).
    const roomFacts = useRef({
        self: "",
        arrived: [] as GameRoomMember[],
        roster: null as PageRoster | null,
    });
    const sentIdentityRef = useRef(false);
    // The avatar the visitor chose in the page's picker during this visit
    // (useGameAvatar.tsx). From then on it is the avatar of the identity
    // the page hands a game, and of the room's seat.
    const wornAvatar = useRef<string | null>(null);
    const roomNow = useRef<GameRoom | null>(null);
    // Whoever plays beside the visitor on this computer, with a controller
    // of their own, is in the trip too (localParty.ts).
    const local = useLocalPlayers({
        post: (kind, data) => postGame.current(kind, data),
        changed: () => announceTrip.current(),
        visitor: () => ({
            name: identity?.name || "You",
            pfp: identity?.pfp || "",
            avatarUrl: wornAvatar.current ?? identity?.avatarUrl ?? "",
        }),
        relay: party && room ? (data) => room.relay(data) : null,
    });
    const partyTrip = () =>
        gameTrip(
            partyRef.current,
            partyRef.current
                ? partyRoomLabel(branchRoom ?? GAME, partyRef.current.id)
                : "",
            roomFacts.current.self,
            roomFacts.current.arrived,
            roomFacts.current.roster
        );
    const tripNow = () => local.trip(partyTrip());
    const lastTrip = useRef("");
    const announceTrip = useRef((force = false) => {
        const trip = tripNow();
        if (!sentIdentityRef.current) return;
        if (!force && tripKey(trip) === lastTrip.current) return;
        lastTrip.current = tripKey(trip);
        postGame.current("party", { party: trip });
    });
    useEffect(() => announceTrip.current(), [identity]);
    useEffect(() => {
        const current = partyRef.current;
        const full = travellingParty(current, travelling, GAME);
        if (current === full) return;
        partyRef.current = full;
        setParty(full);
        announceTrip.current();
    }, [GAME, travelling]);
    const fromGame = (event: MessageEvent) => fromFrame(event, frame.current);
    // Progress and the first frame (gameLoading.ts): a cover until the game
    // has drawn. Dock panels pause a solo game under them (gamePause.ts).
    const loading = useGameLoading(GAME, frame);
    useGamePause(GAME, frame, (message) => send.current(message));
    // Looking for players, and what to do once a match is over.
    const matches = useAfterMatch({
        game: GAME,
        room,
        inParty: !!party,
        go: (href) => goToExperience(href, (to) => router.push(to)),
        focusGame: () => frame.current?.focus(),
        byPad: hands.includes("dpad-down"),
    });
    // Match results: validated, recorded and shown by the page.
    const results = useGameResults({
        game: GAME,
        // A registered game's results are not recorded yet, unless it is
        // one of the site's own.
        recorded: !isolated && (!game.registered || game.house === true),
        fromGame,
        send: (message) => send.current(message),
        signedIn: () =>
            Boolean(
                profile.current.authenticated &&
                    !profile.current.isAnonymous &&
                    profile.current.user?.id
            ),
        selfName: () => identity?.name,
        roster: () => roomFacts.current.roster,
        partyRoom: party && room ? room : null,
        after: matches,
        onClosed: () => frame.current?.focus(),
    });
    // What breaks and how fast it runs on real visits (gameHealth.ts): it
    // only listens, and times the first frame by the loading signal above.
    const usage = useRef<GameUsage | null>(null);
    const healthGame = fieldHealthGame(GAME, !!preview, !!branchRoom);
    // The route this page asks for once a game speaks the latest protocol.
    const configuredRoute = matchConfig({
        game: game.id,
        protocol: Infinity,
        policy: nodeEnv.GAME_DIRECT,
        tried: nodeEnv.GAME_DIRECT_GAMES,
        except: nodeEnv.GAME_DIRECT_EXCEPT,
    });
    const transportHealth = useTransportHealth(
        healthGame,
        gameFrame?.release,
        party ? "party" : "social",
        !configuredRoute
            ? "off"
            : nodeEnv.GAME_DIRECT === "relay"
            ? "relay"
            : "direct"
    );
    const roomHealth = useGameHealth(
        healthGame,
        frame,
        gameFrame?.release,
        ready && !error && playsInRoom
            ? party
                ? "party"
                : "social"
            : undefined,
        transportHealth,
        usage
    );
    // Chat and voice are the page's: carried from the lobby, in this room.
    const social = useGameSocial({
        game: GAME,
        send,
        fromGame,
        selfName: identity?.name,
        selfAvatar: identity?.pfp,
        room,
        roomState,
    });
    // Sound (docs/games/sound.md): the page's one setting, the first
    // gesture, and the game lowered while someone else in the room talks.
    const [workerSpeaking, setWorkerSpeaking] = useState(false);
    useGameAudio({
        game: GAME,
        fromGame,
        send: (message) => send.current(message),
        speaking:
            workerSpeaking ||
            !!social.state?.talking?.some((id) => id !== room?.sessionId),
    });
    // Enter is the page's key for chat (docs/games/keys-focus.md).
    const [chatOpen, setChatOpen] = useState(false);
    const [paymentsRoom] = useState(() => new SocialRoom());
    const walletPanel = useRef<Visit | null>(null);
    const [checkoutBusy, setCheckoutBusy] = useState(false);
    const birdVisit = useRef<BirdVisit>();
    const [walletActivity, setWalletActivity] = useState<WalletActivity>();
    // The postcard bridge lives for the whole frame visit.
    const checkoutActive = useRef(false);
    checkoutActive.current = checkoutBusy;
    // More can put the chat away, as in a space.
    const [chatShown, setChatShown] = useState(true);
    const chatInput = useRef<HTMLInputElement>(null);
    // The page's sound setting, for the dock's button.
    const [muted, setMuted] = useState(false);
    useEffect(() => {
        setMuted(soundStore().get().muted);
        return soundStore().subscribe((setting) => setMuted(setting.muted));
    }, []);
    // Every way out asks the game for its last frame first (gameDeparture.ts).
    const departure = useGameDeparture({
        game: GAME,
        frame,
        post: (kind, data) => postGame.current(kind, data),
        ready,
        room,
        inParty: !!party,
        name: identity?.name || "Someone",
    });
    const parkTravel = useParkTravel(
        GAME === PARK &&
            playsInRoom &&
            ready &&
            !preview &&
            !error &&
            !departure.leaving &&
            !travelAll.travel
            ? room
            : null,
        postGame.current
    );
    const leave = useRef(departure.leave);
    // A place inside the game with its own way out (a film, a river run):
    // while the visitor is in one, the back arrow leaves it, not the game.
    const [scene, setScene] = useState<GameScene | null>(null);
    const scenes = useRef<ReturnType<typeof createGameScenes>>();
    scenes.current ||= createGameScenes({
        post: (kind, data) => postGame.current(kind, data),
    });
    useEffect(
        () => () => cancelPhoto.current?.(),
        [GAME, gameFrame?.src, error, departure.leaving]
    );
    // Changing avatar is the page's (docs/games/avatar-kit.md): the game
    // asks for the picker, the page shows the lobby's, saves the choice
    // and tells the game, which wears it and plays on.
    const avatarPicker = useGameAvatar({
        game: GAME,
        frame,
        fromGame,
        post: (kind, data) => postGame.current(kind, data),
        allowed: () => sentIdentityRef.current && !error,
        pickerHides: GAME === PARK ? lunaPickerHides : undefined,
        onChosen: (avatarUrl) => {
            wornAvatar.current = avatarUrl;
            if (hasPostcard && accountId) rememberParkOutfit(accountId);
            // Everyone else in the room sees it too.
            roomNow.current?.setAvatar(avatarUrl);
        },
    });

    // The lobby's own walk, run, jump and emotes: a game carries no copy,
    // the page hands them over when it asks (docs/games/avatar-kit.md).
    useGameMotion({
        game: GAME,
        fromGame,
        post: (kind, data) => postGame.current(kind, data),
    });

    // The visitor's camera and microphone, which the page owns and hands
    // the game while they share (docs/games/media.md).
    const media = useGameMedia({
        game,
        frame,
        fromGame,
        documentId: () => documentGeneration.current,
    });

    // Live editing (docs/games/live.md): on a development or preview site,
    // a signed-in owner's drafts of this game swap in as they push them.
    const liveStatus = useGameLive({
        game: GAME,
        frame,
        fromGame,
        account: isolated ? null : accountId,
        mode: liveMode,
    });

    // The game keeps its HUD clear of whatever this page floats over it.
    useEffect(
        () =>
            bridgeGameSafeArea(frame.current, GAME, {
                post: (kind, data) => postGame.current(kind, data),
                kindOf: (data: any) => readGameMessage(data?.type, GAME)?.kind,
            }),
        []
    );

    // Lifecycle and identity: the game says hello, gets the identity, then says ready.
    useEffect(() => {
        let disposed = false;
        let greeted = false;
        let sentIdentity = false;
        let sentEnter = false;
        // What a contract game declared in hello; null waits as before.
        let walkable: boolean | null = null;
        let prepared = false;
        let failed = false;
        let contractReported = false;
        let approved: GameIdentity | null = null;
        const inJourney = isLobbyDestination();
        // Arriving from another world (a gallery's search, a portal): the
        // trip's last frame covers the page (utils/nativeWorldTravel.ts)
        // and its view is the one the visitor crouched in. The game is
        // staged in that view under the cover, exactly as the lobby stages
        // it, and the cover lifts on the game standing them up.
        const home = !inJourney && pendingWorldTravel()?.fromHome;
        const stageCharacter =
            home && home.game === GAME ? home.character : undefined;
        const worldTrip = claimWorldArrival(inJourney);
        let canCarry = false;
        let offeredRise = false;
        let standing: (() => void) | undefined;
        const onTrip = inJourney || !!worldTrip;
        let revealed = !onTrip;
        let announcedEntry = false;
        let hints: ReturnType<typeof movementHints> | undefined;
        let focusFrame = 0;
        const entryLifetime = new AbortController();
        const asset = releaseAssetResponder(
            GAME,
            gameFrame,
            entryLifetime.signal
        );
        const post = postGame.current;
        const announceParty = (next: GameParty | null) => {
            if (preview) return;
            partyRef.current = next;
            setParty(next);
            // So the lobby can offer the way back in (gamePartyJoin.ts).
            if (next) rememberGameParty(GAME, next.id);
            announceTrip.current();
        };
        // The page's part of the lifecycle's enter() data, once per visit:
        // with the identity on a direct visit, with the lobby's final view
        // on a trip.
        const sendEnter = (view?: unknown) => {
            if (sentEnter || !sentIdentity || dialect.current === "legacy")
                return;
            sentEnter = true;
            const entry = enterMessage(onTrip, view, tripNow());
            offeredRise = !!(
                canCarry &&
                worldTrip?.keepAvatar &&
                entry.arrival.view
            );
            post("enter", offeredRise ? { ...entry, homeRise: true } : entry);
        };
        announceParty(
            gameParty(readLobbyGroupCohort()) ??
                travellingParty(
                    joinedParty(window.location.search),
                    travelling,
                    GAME
                ) ??
                developmentParty(window.location.search)
        );
        const deliverIdentity = () => {
            if (!disposed && greeted && approved && !sentIdentity) {
                sentIdentity = sentIdentityRef.current = true;
                // The name as a game gets it (gameContract.ts): the same
                // length the runtime keeps.
                post("identity", {
                    ...approved,
                    name: nameForGame(approved.name) || approved.name,
                    avatarUrl: wornAvatar.current ?? approved.avatarUrl,
                    // The lobby's clips are the page's to hand over.
                    ...MOTION_OFFER,
                });
                announceTrip.current(true);
                if (!onTrip) sendEnter();
                setIdentity(approved);
            }
        };
        const announceEntry = () => {
            if (disposed || failed || !prepared || !revealed || announcedEntry)
                return;
            announcedEntry = true;
            focusFrame = requestAnimationFrame(() => {
                focusFrame = 0;
                if (disposed || failed || entryLifetime.signal.aborted) return;
                // A page panel may already have taken focus after ready.
                if (
                    !gamePauseHeld() &&
                    document.activeElement === document.body
                )
                    frame.current?.focus();
                sendEnter();
                post("entered");
                matches.watch.entered();
                local.revealed();
                if (GAME === PARK && LUNA_TURN_ON) turnIntoRegular();
                if (!window.matchMedia?.("(pointer: coarse)")?.matches) {
                    hints = movementHints(
                        GAME,
                        signedInAccount(profile.current),
                        setMovement
                    );
                    if (GAME === PARK) hints.show("walk");
                }
            });
        };
        // Luna Luna: a visitor who arrives as anything but one of the
        // Regulars turns into one, a moment after they are seen
        // (lunaAvatars.ts). The game plays the change with the
        // camera-collision fade where it knows `transition`.
        let regularTimer: ReturnType<typeof setTimeout> | undefined;
        const turnIntoRegular = () => {
            const regular = lunaArrivalAvatar(
                wornAvatar.current ?? approved?.avatarUrl
            );
            if (!regular) return;
            regularTimer = setTimeout(() => {
                if (disposed || failed || wornAvatar.current) return;
                wornAvatar.current = regular.url;
                roomNow.current?.setAvatar(regular.url);
                post(AVATAR_KIND, {
                    ...avatarMessage(regular),
                    transition: "collision",
                });
            }, LUNA_TURN_DELAY_MS);
        };
        const disposeGame = () => {
            if (disposed) return;
            clearTimeout(regularTimer);
            disposed = true;
            entryLifetime.abort();
            arrivalStaged?.();
            cancelAnimationFrame(focusFrame);
            post("dispose");
        };
        // Just before the lobby reveals the game it sends its final
        // third-person view. The game gets it in `enter` (`arrival` for
        // older builds), may stand the visitor in the same framing and
        // answers `arrival-ready`. Games that declared they aren't walkable
        // are revealed at once; silent ones after a short wait.
        let arrivalStaged: (() => void) | null = null;
        const stageArrival = (options: { travelView?: unknown }) =>
            new Promise<void>((resolve) => {
                const view = options?.travelView as
                    | { peers?: unknown }
                    | undefined;
                // A Home-aware game can spend 1.8 s staging its party
                // before two draw frames. Keep the shorter deadline for
                // everyone else, including older sports builds.
                const timer = setTimeout(
                    done,
                    canCarry && worldTrip?.keepAvatar ? 2300 : 1500
                );
                function done() {
                    clearTimeout(timer);
                    arrivalStaged = null;
                    // Felt as the game is revealed; the trip's own document
                    // has already gone quiet.
                    if (view && !disposed && !failed)
                        playArrival(entryLifetime.signal);
                    resolve();
                }
                arrivalStaged = done;
                // The trip's final view carries the members the lobby showed.
                if (partyRef.current && !partyRef.current.late && view?.peers) {
                    const next = gameParty(partyRef.current.id, view.peers);
                    if (next) announceParty(next);
                }
                sendEnter(view);
                if (dialect.current !== "contract")
                    post("arrival", { view: view ?? null });
                if (dialect.current === "contract" && walkable === false)
                    done();
            });
        const unregister = registerLobbyDestinationEntry(
            async () => {},
            disposeGame,
            { prepareReveal: stageArrival, depart: departure.depart }
        );
        if (inJourney) {
            void waitForLobbyDestinationEntry(entryLifetime.signal)
                .then(() => {
                    revealed = true;
                    announceEntry();
                })
                .catch(() => {});
        }
        const fail = (message: string, code: string) => {
            failed = true;
            worldTrip?.lift(true);
            watchdog.stop();
            setStalled(false);
            setError(message);
            failLobbyDestination(message, code);
        };
        const receive = (event: MessageEvent) => {
            if (disposed) return;
            if (
                inJourney &&
                event.origin === window.location.origin &&
                event.source === window.parent &&
                event.data?.type === `${GAME}:lobby-identity`
            ) {
                const lobby = readGameIdentity(event.data);
                if (lobby && !sentIdentity) {
                    approved = lobby;
                    deliverIdentity();
                }
                return;
            }
            if (!fromGame(event)) return;
            const message = readGameMessage(event.data?.type, GAME);
            const type = message?.kind;
            if (type === "movement-hint") {
                const { mode, moved } = event.data;
                if (mode === "walk" || mode === "flight" || mode === null)
                    hints?.show(mode, moved === true);
                return;
            }
            if (type === "scene") {
                if (
                    greeted &&
                    !failed &&
                    dialect.current === message.dialect &&
                    scenes.current.receive(type, event.data)
                )
                    setScene(scenes.current.scene);
                return;
            }
            if (
                type === "pose" &&
                GAME === PARK &&
                (event.data.a === 1 || event.data.a === 2) &&
                readPose(event.data)
            )
                hints?.walkPose();
            if (type === "release-asset") {
                void asset(event.data.path, event.ports?.[0]);
                return;
            }
            if (type === "hello" || type === "first-frame") watchdog.activity();
            else if (type === "progress") watchdog.activity(event.data.value);
            if (type === "ready") local.ready();
            if (type === "home-standing") {
                if (
                    announcedEntry &&
                    !disposed &&
                    !failed &&
                    message.dialect === "contract"
                ) {
                    standing?.();
                    standing = undefined;
                }
            } else if (type === "arrival-ready") {
                // Only the frame that accepted the Home rig can suppress
                // its own body. An older game keeps the ordinary crossover.
                if (
                    arrivalStaged &&
                    offeredRise &&
                    message.dialect === "contract" &&
                    event.data.homeRise === true
                )
                    standing = worldTrip.keepAvatar();
                arrivalStaged?.();
            } else if (type === "hello") {
                if (message.dialect === "contract") {
                    // The contract the build was made for decides whether
                    // it runs here (gameContract.ts, `contractSupport`).
                    const declared = readGameDeclaration(event.data);
                    const support = contractSupport(declared.contract);
                    if (frame.current) {
                        frame.current.dataset.contract = `${declared.contract}`;
                        frame.current.dataset.contractSupport = support;
                    }
                    if (support !== "current" && !contractReported) {
                        contractReported = true;
                        console.warn(contractNotice(GAME, declared.contract));
                    }
                    if (support === "too-old" || support === "too-new") {
                        if (!failed && !prepared)
                            fail(
                                `${gameName} was built for another version of Oncyber and can’t run here yet.`,
                                `${GAME}-contract-${support}`
                            );
                        return;
                    }
                    walkable = declared.walkable;
                    canCarry =
                        support === "current" &&
                        walkable &&
                        event.data.arrival?.homeRise === true;
                    matchProtocol.current = declared.match;
                    local.declared(event.data.party);
                }
                if (greeted && dialect.current !== message.dialect) {
                    cancelPhoto.current?.();
                    setMenuItems([]);
                    setGameSettings([]);
                }
                greeted = true;
                dialect.current = message.dialect;
                // A game that starts over has the visitor in no scene.
                scenes.current.reset();
                setScene(null);
                deliverIdentity();
            } else if (
                type === "park-teleport" &&
                GAME === PARK &&
                greeted &&
                !failed &&
                dialect.current === "contract" &&
                message.dialect === "contract"
            ) {
                parkTravel.setAvailable(event.data.available === true);
            } else if (
                type === "menu" &&
                greeted &&
                !failed &&
                dialect.current === "contract" &&
                message.dialect === "contract"
            ) {
                const items = readGameMenu(event.data.items);
                if (!items) return;
                if (!items.some(isGamePhoto)) cancelPhoto.current?.();
                setMenuItems(items);
                post("menu-ready", { ids: items.map(({ id }) => id) });
            } else if (
                type === "settings" &&
                greeted &&
                !failed &&
                dialect.current === "contract" &&
                message.dialect === "contract"
            ) {
                // The game's list is the truth: its values replace the
                // panel's, so a change the game refused shows as refused.
                const list = readGameSettings(event.data.settings);
                if (!list) return;
                setGameSettings(list);
                post("settings-ready", { ids: list.map(({ id }) => id) });
            } else if (type === "ready" && !prepared && !failed) {
                prepared = true;
                watchdog.stop();
                setStalled(false);
                setError("");
                setReady(true);
                lobbyDestinationPrepared();
                if (worldTrip && !revealed) {
                    // The lobby would ask for this once the game is ready.
                    void stageArrival({ travelView: worldTrip.view }).then(
                        async () => {
                            if (disposed || failed) return;
                            if (worldTrip.align) await worldTrip.align();
                            if (disposed || failed) return;
                            // The cover swaps rigs immediately. Begin the
                            // rise as the world opens around the player.
                            worldTrip.lift();
                            revealed = true;
                            announceEntry();
                        }
                    );
                } else announceEntry();
            } else if (type === "exit" && greeted) {
                leave.current();
            } else if (type === "error" && greeted && !prepared) {
                fail(
                    `${gameName} couldn’t load. It needs a browser with WebGPU or WebGL 2.`,
                    `${GAME}-load-failed`
                );
            }
        };
        window.addEventListener("message", receive);
        // The lobby may have a newer, unsaved carousel selection than the account.
        if (inJourney)
            window.parent.postMessage(
                { type: `${GAME}:identity-request` },
                window.location.origin
            );
        const fallback = setTimeout(
            async () => {
                if (disposed || approved) return;
                const visitor = profile.current;
                const next = await accountIdentity(
                    visitor.userData,
                    stageCharacter
                );
                if (disposed || approved) return;
                approved =
                    hasPostcard && !stageCharacter
                        ? parkIdentity(
                              next,
                              visitor.userData,
                              signedInAccount(visitor)
                          )
                        : next;
                deliverIdentity();
            },
            inJourney ? 250 : 0
        );
        const watchdog = watchGameStartup(
            frame.current,
            !inJourney,
            (obstacle) => {
                if (disposed || prepared || failed) return;
                const message =
                    obstacle === "checkpoint"
                        ? `A browser security check stopped ${gameName} from opening. Try again or return to the lobby.`
                        : obstacle === "unavailable"
                        ? `This version of ${gameName} is unavailable. Try again to load the latest version.`
                        : "";
                if (inJourney) {
                    fail(
                        message ||
                            `${gameName} is taking too long to load. Return to the lobby and try again.`,
                        `${GAME}-load-${obstacle ?? "timeout"}`
                    );
                    return;
                }
                // A direct visit has no lobby trip to cancel. Accept a late
                // ready from this frame until the visitor chooses to retry.
                worldTrip?.lift(true);
                setStalled(true);
                setError(
                    message || `${gameName} is taking longer than expected.`
                );
            }
        );
        return () => {
            disposeGame();
            worldTrip?.lift(true);
            clearTimeout(fallback);
            watchdog.stop();
            window.removeEventListener("message", receive);
            unregister();
        };
    }, []);

    // Saved data: the keys the game declared (docs/games/saved-data.md).
    useEffect(
        () =>
            attachSavedData({
                game: GAME,
                // A published game's keys ride on its entry; a catalogued
                // game's are the page's own list.
                published: preview ? undefined : game.saved,
                house: game.house === true,
                remote: isolated ? null : createRemoteSavedStore(),
                localNamespace: savedNamespace,
                documentId: () => documentGeneration.current,
                fromGame,
                send: (message) => send.current(message),
                account: () => signedInAccount(profile.current),
                // A party's values are kept under the trip's id: the same
                // id the game reads from the trip in `enter` and `party`.
                party: () => partyTrip()?.id ?? null,
            }),
        [GAME, accountId, gameFrame?.src, savedNamespace]
    );

    // A game can ask about its tables before the room below exists (it
    // loads ahead of the visitor's identity): what it asked about is kept
    // from the start, and the room answers it on connecting.
    const askedTables = useRef(new Set<string>());
    useEffect(() => {
        const asked = askedTables.current;
        asked.clear();
        const receive = (event: MessageEvent) => {
            if (!fromGame(event) || kindOf(event) !== "table") return;
            const activity = tableActivity(event.data);
            if (activity !== null && asked.size < 16) asked.add(activity);
        };
        window.addEventListener("message", receive);
        return () => window.removeEventListener("message", receive);
    }, [GAME]);

    // "Find match" on the home opens the game looking for one. A party
    // plays in a room of its own, where nobody else is to be found.
    useEffect(() => {
        matches.watch.findMatch(!party && asksForMatch(window.location.search));
    }, [matches.watch, party]);

    // One shared room per visit, joined with the identity the game shows.
    useEffect(() => {
        if (replaced || !identity || !roomLabel || (accountId && !hasSession))
            return;
        setDisplacedVisit(null);
        let introduced = "";
        const telemetry = transportHealth.current ?? undefined;
        const gameRoom = new GameRoom(
            {
                userId: accountId || getGuestId(),
                name: identity.name,
                pfp: identity.pfp,
                avatarUrl: wornAvatar.current ?? identity.avatarUrl,
                // A seat held through a drop: a party's roster, and any
                // room's matchmaking tables.
                matchKey: matchSeatKey(),
                proof: hasSession ? profile.current.token : undefined,
            },
            (state) => {
                if (state.replaced) setDisplacedVisit(visitId);
                roomHealth?.current?.connection(state.status);
                telemetry?.connection(state.status);
                setRoomState(state);
                // Relaying games need their own room id to tell packets apart.
                if (relay && state.status === "connected") {
                    const id = gameRoom.sessionId;
                    if (id && id !== introduced) {
                        introduced = id;
                        postGame.current("self", { id });
                        if (party) {
                            roomFacts.current.self = id;
                            announceTrip.current();
                        }
                    }
                }
            },
            roomLabel,
            game.peers,
            telemetry
        );
        if (relay)
            gameRoom.onRelay(
                (from, data) =>
                    departure.relayed(from, data) ||
                    local.relayed(from, data) ||
                    results.fromParty(data, from) ||
                    postGame.current("net", { from, data })
            );
        // A party's room also carries its roster and the match channel. The
        // roster is part of the trip: the game hears it through `party`.
        const ice = matchConfig({
            game: game.id,
            protocol: matchProtocol.current,
            policy: nodeEnv.GAME_DIRECT,
            tried: nodeEnv.GAME_DIRECT_GAMES,
            except: nodeEnv.GAME_DIRECT_EXCEPT,
        });
        usage.current?.voice(() => gameRoom.voiceUse());
        const match = party
            ? new MatchBridge(
                  (kind, data) => {
                      if (kind !== "roster")
                          return postGame.current(kind, data);
                      roomFacts.current.roster = (data as any).roster ?? null;
                      announceTrip.current();
                  },
                  undefined,
                  ice,
                  edgeClock(nodeEnv.GAME_CLOCK),
                  telemetry
              )
            : null;
        // Matchmaking works in any game room, public or a party's.
        const tables = new TablesBridge(
            (kind, data) => postGame.current(kind, data),
            undefined,
            ice,
            telemetry,
            unsaidTableRoute(
                game.id,
                nodeEnv.GAME_DIRECT,
                nodeEnv.GAME_DIRECT_GAMES
            )
        );
        tables.watch(askedTables.current);
        tables.observe(matches.watch);
        gameRoom.onRoom = (joined, reconnecting) => {
            if (nodeEnv.SOCIAL_COMMERCE) paymentsRoom.attach(joined);
            match?.attach(joined, reconnecting);
            tables.attach(joined, reconnecting);
        };
        // The room passes on a moderator's commands only.
        gameRoom.onCommand = (from, command) => {
            if (command.type !== TRAVEL_ALL_COMMAND) {
                parkTravel.receive.current(gameRoom, from, command);
                return;
            }
            const sender = gameRoom.state.contacts.find(
                (contact) => contact.id === from
            );
            const travel = readTravelAll(
                command.data,
                { sessionId: from, self: gameRoom.sessionId, moderator: true },
                { name: sender?.name || "", avatar: sender?.avatar || "" },
                window.location.pathname
            );
            if (travel) offerTravel.current(travel);
        };
        roomNow.current = gameRoom;
        setRoom(gameRoom);
        void gameRoom.connect();
        const receive = (event: MessageEvent) => {
            if (!fromGame(event)) return;
            const kind = kindOf(event);
            if (match && kind === "match") {
                match.send(event.data);
                return;
            }
            if (match && kind === "room-time") {
                match.askTime(event.data);
                return;
            }
            if (match && kind === "physics") {
                match.physics(event.data);
                return;
            }
            if (kind === "table") {
                tables.request(event.data);
                return;
            }
            if (kind === "table-data") {
                tables.data(event.data);
                return;
            }
            if (relay && kind === "net") {
                // Party notices are the page's to send, not the game's.
                const { data } = event.data;
                if (!readPartyLeave(data) && !readLocalPacket(data))
                    gameRoom.relay(data);
                return;
            }
            if (kind !== "pose") return;
            const pose = readPose(event.data);
            if (pose) gameRoom.setPose(pose);
        };
        window.addEventListener("message", receive);
        // Deliver motion on the patch that carries it. Keep a heartbeat
        // for voice and roster changes even when the room is standing still.
        let lastSample = -Infinity;
        const publishPeers = () => {
            lastSample = performance.now();
            const players = gameRoom.samplePeers();
            roomHealth?.current?.sample(players, gameRoom.state.players);
            telemetry?.poseSample(players, gameRoom.state.players);
            telemetry?.tick(gameRoom.state.players);
            if (playsInRoom) postGame.current("peers", { players });
            // In a party's room, the roster is who has arrived.
            if (party) {
                roomFacts.current.arrived = gameRoom.arrived;
                announceTrip.current();
            }
        };
        if (playsInRoom) gameRoom.onPatch = publishPeers;
        const timer = setInterval(() => {
            if (performance.now() - lastSample >= PEER_INTERVAL - 5)
                publishPeers();
        }, PEER_INTERVAL);
        return () => {
            roomHealth?.current?.reset();
            gameRoom.onPatch = null;
            clearInterval(timer);
            window.removeEventListener("message", receive);
            postGame.current("peers", { players: [] });
            roomFacts.current = { self: "", arrived: [], roster: null };
            local.left();
            if (roomNow.current === gameRoom) roomNow.current = null;
            setRoom(null);
            setRoomState(null);
            usage.current?.voice(null);
            match?.dispose();
            tables.dispose();
            void gameRoom.close();
        };
    }, [
        identity,
        roomLabel,
        relay,
        playsInRoom,
        accountId,
        hasSession,
        replaced,
        visitId,
        paymentsRoom,
    ]);

    // Release input and the visit's checkout as well as the room. Switching
    // tabs or refreshing a login must never silently take the avatar back.
    useEffect(() => {
        if (!replaced) return;
        document.exitPointerLock?.();
        const game = frame.current;
        game?.setAttribute("inert", "");
        const resume = holdGamePause();
        return () => {
            game?.removeAttribute("inert");
            resume();
        };
    }, [replaced]);

    // Removed by a moderator: say so, then back to where they came from.
    const removed = !!roomState?.removed;
    useEffect(() => {
        if (!removed) return;
        const timer = setTimeout(() => leave.current(), REMOVED_NOTICE_MS);
        return () => clearTimeout(timer);
    }, [removed]);
    useEffect(() => {
        if (
            partyMic &&
            (roomState?.voiceState === "live" ||
                roomState?.voiceState === "connecting")
        )
            room?.muteVoice();
    }, [!!partyMic, room, roomState?.voiceState]);
    const micState = partyMic?.state ?? roomState?.voiceState;
    const voiceError = partyMic?.error ?? roomState?.voiceError;
    const voiceLive = micState === "live";
    const connected = roomState?.status === "connected";
    const voiceConnecting = micState === "connecting";
    const canCancel = !partyMic && voiceConnecting && !!voiceError;
    const micStatus =
        voiceConnecting || (voiceLive && !!voiceError)
            ? ("pending" as const)
            : voiceLive
            ? ("live" as const)
            : ("off" as const);
    // The voice area the visitor is in, beside the head count.
    const areaName = roomState?.voiceArea
        ? voiceAreaName(roomState.voiceArea.id)
        : "";
    const areaLabel = areaName
        ? ` · ${areaName} (${roomState.voiceArea.count})`
        : "";
    const backToGame = () => frame.current?.focus();
    // On a phone the chat is a dock button already (ExperienceShell).
    const phone = useMediaQuery(nativePhoneControlsQuery);
    const credits = useGameCredits({
        game: ready && !error ? GAME : undefined,
        title: game.title,
        base: frameBase(GAME, gameFrame),
        onClose: backToGame,
    });
    // Checkout follows the promoted release on both game URLs. A preview
    // of a draft or retained revision may have the same release hash.
    const hostedRelease =
        preview === undefined &&
        gameFrame?.source === "hosted" &&
        !!gameFrame.release &&
        gameFrame.src ===
            `${LOCAL_RELEASES_PATH}/${GAME}/${gameFrame.release}/index.html`;
    // A single pinned park branch shares the observation host with
    // Birdwatching. Keep every other branch outside the commerce bridge.
    const birdSite =
        nodeEnv.TEMPO_MAINNET &&
        nodeEnv.TEMPO_EMBEDDED &&
        previewSigner() &&
        !!game.registered &&
        typeof window !== "undefined" &&
        window.top === window &&
        window.location.origin === TEMPO_ORIGIN;
    const birdPark =
        birdSite &&
        nodeEnv.GAME_COMMERCE &&
        GAME === PARK &&
        isLunaBirdsFrame(gameFrame);
    const hostedPark =
        (hostedRelease || birdPark) && nodeEnv.GAME_COMMERCE && GAME === PARK;
    const watchingBirds =
        birdSite &&
        (birdPark ||
            (hostedRelease &&
                GAME === "birdwatching" &&
                gameFrame.release === "dc6f323b2ee27d7c")) &&
        ready &&
        !replaced &&
        !liveStatus &&
        !error &&
        !departure.leaving;
    // A preview can request one hosted review from the promoted park. The
    // preview itself gets no wallet capability, even during a test visit.
    const checkoutHost =
        !nodeEnv.GAME_COMMERCE &&
        hostedRelease &&
        GAME === PARK &&
        game.registered &&
        gameFrame.hostFeatures?.includes("commerce") &&
        liveMode === "published" &&
        nodeEnv.GAME_CHECKOUT_HOST;
    const shared = hostedPark && gameFrame.hostFeatures;
    const gameWallet =
        !replaced &&
        !watchingBirds &&
        nodeEnv.SOCIAL_COMMERCE &&
        !checkoutHost &&
        !(GAME === PARK && nodeEnv.TEMPO_MAINNET) &&
        isSignedIn &&
        !!accountId &&
        ready &&
        !error &&
        !departure.leaving &&
        !liveStatus &&
        !!game.registered &&
        hostedRelease &&
        (GAME !== PARK || (shared && shared.includes("commerce"))) &&
        previewSite(location.origin);
    const changeSetting = (id: string, value: GameSettingValue) => {
        // Show it at once; the game applies it and may answer with its own
        // list.
        setGameSettings((list) =>
            list.map((setting) =>
                setting.id === id
                    ? ({ ...setting, value } as GameSetting)
                    : setting
            )
        );
        postGame.current("setting-change", { id, value });
    };
    const dockPanels = useGameDockPanels({
        users: roomLabel
            ? {
                  status: roomState?.status ?? "connecting",
                  self: {
                      id: room?.sessionId ?? "",
                      name: identity?.name || "Guest",
                      avatar: identity?.pfp || "",
                  },
                  contacts: roomState?.contacts ?? [],
                  goTo: parkTravel.goTo,
                  sendGift: gameWallet
                      ? (id) => walletPanel.current?.open(id)
                      : undefined,
                  talking: social.state?.talking ?? [],
                  // Only once the room plans voice; older rooms connect everyone.
                  hearing: roomState?.voiceHeard
                      ? { people: roomState.voiceHeard, area: areaName }
                      : null,
                  moderation:
                      room && roomState?.moderator
                          ? {
                                summonAll: parkTravel.summonAll,
                                mute: (id) => room.mute(id),
                                remove: (id) => room.remove(id),
                                travelAll: (destination) =>
                                    room.broadcast(
                                        travelAllCommand(destination)
                                    ),
                            }
                          : null,
              }
            : undefined,
        menu: {
            items: [...matches.rows, ...menuItems],
            select: (id) => {
                if (matches.select(id)) return;
                if (
                    id !== "photo" ||
                    !menuItems.some(isGamePhoto) ||
                    dialect.current !== "contract" ||
                    typeof MessageChannel === "undefined" ||
                    typeof ImageBitmap === "undefined"
                )
                    return postGame.current("menu-action", { id });
                if (
                    !ready ||
                    error ||
                    departure.leaving ||
                    !frame.current?.contentWindow
                )
                    return;
                if (checkoutActive.current) return;
                cancelPhoto.current?.();
                const request = photoRequest(gameName);
                cancelPhoto.current = request.cancel;
                try {
                    send.current(
                        { type: GAME + ":menu-action", id },
                        request.reply
                    );
                } catch {
                    request.cancel();
                    postGame.current("menu-action", { id });
                }
            },
        },
        settings: { items: gameSettings, change: changeSetting },
        onCredits: credits.show,
        chat:
            ready && !error && roomLabel && !phone
                ? { shown: chatShown, setShown: setChatShown }
                : undefined,
        onClosed: backToGame,
        gameId: game.id,
    });
    // The dock, as a space has it (features/content-host/ExperienceShell):
    // the page's own buttons over every game.
    const actions = [
        ...(gameWallet
            ? [
                  {
                      id: "game-wallet",
                      label: "Game wallet",
                      icon: "wallet",
                      onClick: () => walletPanel.current?.open(),
                  },
              ]
            : []),
        ...(roomLabel || partyMic
            ? [
                  {
                      id: "voice",
                      micStatus,
                      label:
                          partyMic && !voiceConnecting
                              ? voiceLive
                                  ? "Mute party microphone"
                                  : "Enable party microphone"
                              : canCancel
                              ? "Cancel microphone reconnect"
                              : voiceLive
                              ? "Mute microphone"
                              : voiceConnecting
                              ? "Connecting voice…"
                              : "Enable microphone",
                      icon: voiceLive ? "mic" : "mic-off",
                      active: voiceLive,
                      shortcut: GAME_MIC_KEY,
                      disabled: partyMic
                          ? voiceConnecting
                          : !room ||
                            (!canCancel && (!connected || voiceConnecting)),
                      onClick: () => {
                          if (partyMic) partyMic.toggle();
                          else void room?.toggleVoice();
                          backToGame();
                      },
                  },
              ]
            : []),
        {
            id: "avatar",
            label: "Avatars",
            icon: "user",
            onClick: () => {
                document.exitPointerLock?.();
                avatarPicker.open();
            },
        },
        {
            id: "sound",
            label: muted ? "Turn sound on" : "Turn sound off",
            icon: muted ? "volume-x" : "volume-2",
            active: !muted,
            keys: { keyboard: "M" },
            onClick: () => {
                toggleSound();
                backToGame();
            },
        },
        // Search worlds and More, as a space has them.
        ...dockPanels.actions,
    ];
    const chatHidden =
        (!chatShown && !phone) || !!dockPanels.panel || avatarPicker.isOpen;
    useEffect(() => {
        if (chatHidden) setChatOpen(false);
    }, [chatHidden]);
    const park =
        !replaced &&
        !preview &&
        GAME === PARK &&
        ready &&
        !error &&
        !departure.leaving;
    const selling = hostedPark && park && !liveStatus;
    useBirdLandings(
        park && !liveStatus && !!game.registered,
        gameFrame,
        room,
        frame
    );
    const staff = useWorkerTalk({
        active: !preview && hasWorkers && ready && !error && !departure.leaving,
        gameId: GAME,
        npcCast,
        account: accountId || undefined,
        name: identity?.name,
        avatar: identity?.pfp,
        blocked:
            checkoutBusy ||
            !!dockPanels.panel ||
            avatarPicker.isOpen ||
            !!credits.panel,
        fromGame,
        post: postGame.current,
        roomMic: voiceLive,
        speaking: setWorkerSpeaking,
        conversation: social.conversation,
        chatOpen: chatOpen && !chatHidden,
        showChat: () => setChatShown(true),
    });
    const chat =
        ready && !error && (roomLabel || hasWorkers)
            ? {
                  social: staff.social,
                  directRequest: staff.directRequest,
                  onDirectChange: hasWorkers ? staff.onDirectChange : undefined,
                  open: chatOpen && !chatHidden,
                  onOpenChange: setChatOpen,
                  hidden: chatHidden,
                  spaceLabel: party ? "party" : "game",
                  maxMessageLength: CHAT_TEXT_MAX,
                  // The game already shows voice activity on avatar badges.
                  notices: (
                      <>
                          <TravelChoiceNotice />
                          {staff.notice}
                      </>
                  ),
                  inputRef: chatInput,
                  inputAttributes: { [GAME_CHAT_ATTRIBUTE]: "" },
                  returnFocusRef: frame,
              }
            : undefined;

    // Optional rollback for the single release that predates the shared SDK.
    const legacy =
        hostedPark &&
        !shared &&
        nodeEnv.GAME_POSTCARD &&
        gameFrame.release === postcard.base;
    const hasPostcard = legacy || !!(shared && shared.includes("moments"));
    const frameSrc = legacy
        ? `/game-builds/${postcard.folder}/index.html`
        : gameFrame?.src ?? committedFrame(GAME).src;
    useEffect(
        () => () => cancelPhoto.current?.(),
        [GAME, frameSrc, checkoutBusy, error, departure.leaving]
    );
    // Where photos are really sold, a visitor never sees the simulator.
    const [photoShop, setPhotoShop] = useState(false);
    const openPhotoShop = useCallback(() => setPhotoShop(true), []);
    const collecting = hasPostcard && selling && !photoShop;
    const checkoutEnabled =
        selling &&
        (legacy || (shared && shared.includes("commerce"))) &&
        (nodeEnv.TEMPO_MAINNET
            ? !legacy && !!game.registered && location.origin === TEMPO_ORIGIN
            : previewSite(location.origin));
    const guestArrival = useRef(!accountId);
    useEffect(() => {
        if (!hasPostcard || !accountId || !guestArrival.current) return;
        guestArrival.current = false;
        if (identity)
            rememberParkOutfit(
                accountId,
                wornAvatar.current ?? identity.avatarUrl
            );
    }, [hasPostcard, accountId, identity]);
    // An iframe load invalidates the previous bridge even when the URL
    // stays the same. Re-announce the capability to the new document.
    const [postcardDocument, setPostcardDocument] = useState(0);
    const [guestPrint, setGuestPrint] = useState<React.ReactNode>(null);
    const mintAccount =
        nodeEnv.MOMENT_TRIAL && isSignedIn ? accountId : undefined;
    useEffect(() => {
        if (!collecting || !frame.current) return;
        const source = frame.current;
        const generation = documentGeneration.current;
        const controller = new AbortController();
        let detach: (() => void) | undefined;
        void import("./commerce/moments/bridge")
            .then(async ({ mountMomentPreview }) => {
                if (
                    controller.signal.aborted ||
                    window.top !== window ||
                    !previewSite(location.origin)
                )
                    return;
                let attach = mountMomentPreview;
                if (nodeEnv.MOMENT_TRIAL && location.origin === shopSite()) {
                    try {
                        const { prepareHost, prepareGuest } = await import(
                            "@features/games/commerce/moments/live"
                        );
                        attach = !mintAccount
                            ? prepareGuest(setGuestPrint)
                            : (await prepareHost(
                                  mintAccount,
                                  controller.signal
                              )) ?? attach;
                    } catch {
                        // Unavailable or unverified visitors still get the labeled simulator.
                    }
                }
                if (
                    !controller.signal.aborted &&
                    source === frame.current &&
                    generation === documentGeneration.current
                )
                    detach = attach({
                        cover: game.thumbnail,
                        frame: source,
                        busy: () =>
                            generation !== documentGeneration.current ||
                            checkoutActive.current ||
                            gamePauseHeld(),
                        pause: holdGamePause,
                    });
            })
            .catch(() => {
                // An unavailable host feature must never stop the 3D print.
            });
        return () => {
            controller.abort();
            detach?.();
        };
    }, [
        collecting,
        accountId,
        mintAccount,
        frameSrc,
        game.thumbnail,
        postcardDocument,
    ]);

    return (
        <main
            style={{
                position: "fixed",
                inset: 0,
                background: gameChrome.color.frame,
                color: gameChrome.color.ink,
            }}
        >
            {roomLabel && ready && !error && (
                <span
                    role="status"
                    aria-atomic="true"
                    style={{ position: "absolute", clipPath: "inset(50%)" }}
                >
                    {voiceLive
                        ? "Microphone on"
                        : voiceConnecting
                        ? "Connecting microphone"
                        : micState === "muted"
                        ? "Microphone muted"
                        : "Microphone off"}
                </span>
            )}
            {preview && (
                <span
                    role="status"
                    style={{
                        position: "absolute",
                        zIndex: 1,
                        top: "1rem",
                        left: "50%",
                        transform: "translateX(-50%)",
                        color: gameChrome.color.ink,
                        background: gameChrome.color.frame,
                        padding: "0.4em 0.8em",
                        borderRadius: "1em",
                        pointerEvents: "none",
                    }}
                >
                    Preview · v{preview}
                </span>
            )}
            <iframe
                ref={frame}
                src={frameSrc}
                data-release={gameFrame?.release ?? undefined}
                title={title}
                sandbox={CONTENT_SANDBOX}
                onLoad={() => {
                    cancelPhoto.current?.();
                    if (documentGeneration.current++ && GAME === PARK) {
                        parkTravel.setAvailable(false);
                        postGame.current("park-teleport", { probe: true });
                    }
                    if (hasPostcard)
                        setPostcardDocument(documentGeneration.current);
                }}
                referrerPolicy="no-referrer"
                allow={`${CONTENT_PERMISSIONS}; gamepad *`}
                {...({ credentialless: "" } as any)}
                style={{
                    width: "100%",
                    height: "100%",
                    border: 0,
                    display: "block",
                }}
            />
            {/* One loading screen for every world, a game's too: the
                host's stars until it has drawn. */}
            {!error && (
                <WorldStars
                    phase={loading.phase === "loading" ? "loading" : "ready"}
                    gated={false}
                />
            )}
            {movement &&
                !checkoutBusy &&
                !error &&
                !departure.leaving &&
                !chatOpen &&
                !dockPanels.panel &&
                !avatarPicker.isOpen &&
                !credits.panel &&
                !media.prompting &&
                !results.card && <MovementHint mode={movement} />}
            {staff.node}
            {collecting && !mintAccount && guestPrint}
            {watchingBirds && (
                <BirdCheckout
                    key={JSON.stringify(["birds", GAME, accountId, frameSrc])}
                    birdVisit={birdPark ? birdVisit : undefined}
                    fundingProfile={fundingProfile}
                    account={isSignedIn ? accountId : undefined}
                    frame={frame}
                    onBusyChange={setCheckoutBusy}
                />
            )}
            {watchingBirds && birdPark && hasPostcard && (
                <PhotoCheckout
                    key={JSON.stringify(["photos", GAME, frameSrc])}
                    generation={postcardDocument}
                    birdVisit={birdVisit}
                    fundingProfile={fundingProfile}
                    account={isSignedIn ? accountId : undefined}
                    anonymous={isAnonymous}
                    frame={frame}
                    busy={() => checkoutActive.current || gamePauseHeld()}
                    onBusyChange={setCheckoutBusy}
                    onShop={openPhotoShop}
                />
            )}
            {gameWallet && (
                <SocialCheckout
                    key={JSON.stringify([GAME, accountId, frameSrc])}
                    site={{
                        game: GAME,
                        release: gameFrame.release,
                        branch: false,
                    }}
                    title={gameName}
                    frameSrc={frameSrc}
                    products={catalogFor(GAME, gameFrame.products)}
                    account={accountId}
                    frame={frame}
                    room={paymentsRoom}
                    controls={walletPanel}
                    onBusyChange={setCheckoutBusy}
                />
            )}
            {checkoutHost &&
                park &&
                !liveStatus &&
                previewOrigin(location.origin) && (
                    <BranchCheckout
                        key={JSON.stringify([GAME, accountId, frameSrc])}
                        frame={frame}
                        host={checkoutHost}
                        onBusyChange={setCheckoutBusy}
                    />
                )}
            {checkoutEnabled && nodeEnv.TEMPO_MAINNET && (
                <MainnetCheckout
                    key={JSON.stringify([GAME, accountId, frameSrc])}
                    birdVisit={birdPark ? birdVisit : undefined}
                    fundingProfile={fundingProfile}
                    account={isSignedIn ? accountId : undefined}
                    frame={frame}
                    onActivity={setWalletActivity}
                    onBusyChange={setCheckoutBusy}
                />
            )}
            {checkoutEnabled && !nodeEnv.TEMPO_MAINNET && !gameWallet && (
                <WorldCheckout
                    key={JSON.stringify([GAME, frameSrc])}
                    title={gameName}
                    cover={"/" + stand.commerce.products.lemonade.image}
                    shop={stand.commerce}
                    onBusyChange={setCheckoutBusy}
                    frame={frame}
                    account={isSignedIn ? accountId : undefined}
                    login={walletConnection}
                />
            )}
            {/* What visitors write, over their avatars (voice-chat.md). */}
            <VisitorSpeech
                game={GAME}
                active={ready && !error && !departure.leaving}
                messages={social.conversation.messages}
                self={room?.sessionId || ""}
                selfName={identity?.name}
                selfPhoto={identity?.pfp}
                contacts={roomState?.contacts ?? []}
                frame={frame}
                fromGame={fromGame}
                post={postGame.current}
            />
            {departure.offer}
            {!departure.leaving && (
                <PhoneDock data-dock-panel={dockPanels.panel || undefined}>
                    <ExperienceShell
                        walletActivity={walletActivity}
                        checkoutOpen={checkoutBusy}
                        // M comes through the game's input layer here.
                        soundKey={false}
                        // The avatar picker owns the bottom of the screen
                        // while it is open, as over a space.
                        dockAway={avatarPicker.isOpen}
                        title={gameName}
                        onExit={() => leave.current()}
                        // Back goes one step: out of the scene the visitor
                        // is in, and out of the game from the game itself.
                        onBack={() => {
                            if (!scenes.current.back()) leave.current();
                        }}
                        exitLabel={sceneExitLabel(scene)}
                        menu={{
                            keyboard: hands.includes(GAME_MENU_KEY),
                            resume: backToGame,
                            ...(ready && !error
                                ? {
                                      // The page's own lines of the moment.
                                      // The game's are in More, a row away.
                                      rows: matches.rows.map((row) => ({
                                          ...row,
                                          run: () =>
                                              void matches.select(row.id),
                                      })),
                                      settings: {
                                          items: gameSettings,
                                          change: changeSetting,
                                      },
                                      people: roomLabel
                                          ? roomState?.contacts
                                          : undefined,
                                      openPeople: dockPanels.openPeople,
                                  }
                                : {}),
                        }}
                        status={
                            error
                                ? "Could not load"
                                : loading.phase === "loading"
                                ? "Loading…"
                                : undefined
                        }
                        connection={
                            roomLabel
                                ? {
                                      state: connected
                                          ? "connected"
                                          : replaced ||
                                            roomState?.status === "error"
                                          ? "offline"
                                          : "connecting",
                                      count: roomState?.players ?? 0,
                                      label: connected
                                          ? `${roomState.players} ${
                                                party
                                                    ? "in your party"
                                                    : crowdLabel
                                            }${areaLabel}`
                                          : undefined,
                                  }
                                : undefined
                        }
                        actions={ready && !error ? actions : []}
                        chat={chat}
                        notice={
                            replaced
                                ? {
                                      message:
                                          "You joined this world elsewhere.",
                                      actionLabel: "Play here",
                                      onRetry: () => setDisplacedVisit(null),
                                  }
                                : removed
                                ? {
                                      message:
                                          "A moderator removed you from this world.",
                                  }
                                : parkTravel.message
                                ? { message: parkTravel.message }
                                : voiceError && ready && !error
                                ? { message: voiceError }
                                : undefined
                        }
                    >
                        {ready && !error && dockPanels.node}
                    </ExperienceShell>
                </PhoneDock>
            )}
            {ready && !error && credits.panel}
            {parkTravel.summon && (
                <LobbySummonNotice
                    standalone
                    summon={parkTravel.summon}
                    onGo={parkTravel.go}
                    onStay={parkTravel.stay}
                />
            )}
            <TravelAllNotice
                travel={travelAll.travel}
                left={travelAll.left}
                onGo={travelAll.go}
                onStay={travelAll.stay}
            />
            {!error && !replaced && (
                <GameInputLayer
                    muteMicrophone={
                        partyMic?.mute ??
                        (roomLabel ? () => room?.muteVoice() : undefined)
                    }
                    menuPauses={ready && !sharedRoom && !game.together}
                    onHands={setHands}
                    choosingAvatar={avatarPicker.isOpen}
                    tabToChat={
                        GAME === PARK &&
                        !!chat &&
                        !chat.open &&
                        !preview &&
                        !checkoutBusy &&
                        !results.card &&
                        !departure.leaving
                    }
                    panelOpen={
                        checkoutBusy ||
                        !!dockPanels.panel ||
                        !!credits.panel ||
                        media.prompting ||
                        !!parkTravel.summon
                    }
                    game={GAME}
                    frame={frame}
                    send={send.current}
                    fromGame={fromGame}
                    onChat={() => {
                        if (
                            !chat ||
                            checkoutBusy ||
                            dockPanels.panel ||
                            avatarPicker.isOpen ||
                            document.documentElement.hasAttribute(
                                "data-party-chat-open"
                            )
                        )
                            return;
                        setChatShown(true);
                        setChatOpen(true);
                    }}
                />
            )}
            {ready && !error && results.card}
            {ready && !error && !results.card && matches.search && (
                <SearchPill
                    search={matches.search}
                    onCancel={() => {
                        matches.watch.stop();
                        backToGame();
                    }}
                />
            )}
            {!error && avatarPicker.node}
            {liveStatus}
            {media.node}
            {error && (
                <GameNotice role="status">
                    <p style={{ margin: 0 }}>{error}</p>
                    {stalled && (
                        <ActionButton
                            $variant="white"
                            $shape="pill"
                            onClick={() => window.location.reload()}
                        >
                            Try again
                        </ActionButton>
                    )}
                    <ActionButton
                        as="a"
                        $variant="white"
                        $shape="pill"
                        href="/?lobby=1"
                        onClick={(event) => {
                            if (requestLobbyDestinationBack())
                                event.preventDefault();
                        }}
                    >
                        Back to lobby
                    </ActionButton>
                </GameNotice>
            )}
        </main>
    );
}

/** The dock over a game, on a phone, as over a space (phoneDock.ts). */
const PhoneDock = styled.div`
    display: contents;
    ${phoneDockStyles}
    /* Search owns the bottom of the screen, as in a space. */
    &[data-dock-panel="search"] .experience-dock {
        visibility: hidden;
        pointer-events: none;
    }
`;
