import {
    useContext,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import styled from "styled-components";
import { UserContext } from "@components/context/UserContext";
import { useCyberTranslation } from "@components/context/I18nContext";
import { joinedParty } from "@features/games/room/gamePartyJoin";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import { ActionButton } from "@styles/brand";
import { baseTokens as base } from "@styles/tokens";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import { promptGlass } from "@ui/components/PromptGlass";
import { lobbyAvatarScale } from "@utils/avatarSize";
import {
    consoleTravelReady,
    launchConsoleGame,
} from "@utils/consoleGameTravel";
import { goToExperience, goToLobby } from "@utils/experienceNavigation";
import { guestId, guestName } from "@utils/guestIdentity";
import { readTravelAvatar } from "@utils/travelAvatar";
import { followPartyReturn, type PartyPlay } from "./partyLine";
import { insideFrame, partyStore } from "./partyStore";
import { usePartyVoice } from "./partyVoice";
import { returnTarget } from "./partyView";

/** Long enough to read where the party goes, and to stay instead. */
const NOTICE_MS = 3000;
/** Home can bind a cold rig before everyone's first animation frame. */
const PARTY_LEAD_MS = 500;
/** Home and the lobby carry the party on the connection they have anyway. */
const HOME = new Set(["/", "/landing-carousel"]);
/** Pages that show no game and no menu, and never a party. */
const APART = new Set(["/gl/[id]", "/join-player", "/dev/lobby-network"]);

/**
 * The party on every page: it tells the party's connection which page this
 * is, and brings the visitor along when the leader starts a game.
 */
export default function PartyCompanion() {
    const [top, setTop] = useState(false);
    useEffect(() => setTop(!insideFrame()), []);
    const { pathname } = useRouter();
    if (!top) return null;
    return (
        <>
            {!APART.has(pathname) && <Companion />}
            <LiveMic />
        </>
    );
}

/** Party audio survives navigation. Keep a way to stop sending even on
 * a page without a dock, or while a slow destination is still loading. */
function LiveMic() {
    const mic = usePartyVoice();
    const { t } = useCyberTranslation();
    if (mic?.state !== "live") return null;
    return createPortal(
        <Mute $shape="pill" onClick={mic.mute} data-party-mute="">
            <ExperienceControlIcon name="mic" size={19} />
            {t("Mute party microphone")}
        </Mute>,
        document.body
    );
}

const Mute = styled(ActionButton)`
    ${promptGlass}
    position: fixed;
    z-index: var(--zIndex-snackbar);
    left: 50%;
    bottom: calc(env(safe-area-inset-bottom) + 16px);
    transform: translateX(-50%);
    gap: 8px;
    white-space: nowrap;
    body:has(
            :is(
                    [data-console-mic],
                    [data-lobby-mic],
                    [data-dock-action="voice"]
                ):enabled[aria-pressed="true"]
        )
        & {
        display: none;
    }
`;

function Companion() {
    const router = useRouter();
    const {
        user,
        userData,
        token,
        authenticated,
        isAnonymous,
        isAnonInitialized,
    } = useContext(UserContext);
    const photo = useProfilePhoto(userData);
    const member = authenticated && !isAnonymous;
    const userId = (member && user?.id) || guestId();
    const username = (member && userData?.username) || guestName(userId);
    const connects = !HOME.has(router.pathname);
    const model = readTravelAvatar(userData)?.url ?? "";
    const scale = lobbyAvatarScale(userData?.settings);
    const { asPath } = router;
    const store = partyStore();

    useEffect(() => {
        if (!isAnonInitialized) return;
        store.setPage({
            identity: {
                userId,
                username,
                avatar: photo,
                token: (member && token) || undefined,
                vrmUrl: model,
                scale,
            },
            connects,
            play: joinedParty(asPath.split("?")[1]?.split("#")[0] ?? "")?.id,
        });
    }, [
        store,
        isAnonInitialized,
        userId,
        username,
        photo,
        member,
        token,
        model,
        scale,
        connects,
        asPath,
    ]);
    useEffect(() => () => store.setPage(null), [store]);

    const call = useSyncExternalStore(store.subscribe, store.call, () => null);
    const leads = !!store.read().view?.leader;
    if (!call) return null;
    return (
        <Follow
            key={call.id}
            call={call}
            at={store.callAt(call.id)}
            leads={leads}
            answer={() => store.answerCall(call.id)}
        />
    );
}

/** Takes this page to the party's game, unless the visitor stays. */
function Follow({
    call,
    at,
    leads,
    answer,
}: {
    call: PartyPlay;
    at?: number;
    leads: boolean;
    answer: () => boolean;
}) {
    const router = useRouter();
    const { t } = useCyberTranslation();
    const trip = useRef<AbortController>();
    useEffect(() => {
        const join = async (href: string) => {
            const before = window.location.href;
            const push = async () => {
                try {
                    return await router.push(href);
                } catch {
                    return false;
                }
            };
            if (await push()) return true;
            // A concurrent Next transition may cancel the push. Retry once
            // only while still on this page with this exact call available.
            const play = partyStore().read().view?.play;
            if (
                window.location.href !== before ||
                play?.id !== call.id ||
                play.joined
            )
                return false;
            return push();
        };
        const go = () => {
            if (!answer()) return;
            const target = returnTarget(call.destination);
            if (target) {
                if (followPartyReturn(target)) return;
                const here = HOME.has(router.pathname);
                const inLobby = here && router.query.lobby === "1";
                if (target === "lobby") {
                    if (!inLobby)
                        goToLobby(() => void router.push("/?lobby=1"));
                } else if (inLobby) void router.push("/");
                else if (!here)
                    goToExperience("/", (href) => router.push(href));
                return;
            }
            const { href } = call;
            // The same game again, in the party's own room this time.
            if (href.split("?")[0] === window.location.pathname)
                void join(href);
            else goToExperience(href, join);
        };
        if (returnTarget(call.destination)) return go();
        const now = performance.now();
        let timer: ReturnType<typeof setTimeout>;
        const usual = () => {
            if (leads) go();
            else timer = setTimeout(go, NOTICE_MS);
        };
        if (
            HOME.has(router.pathname) &&
            router.query.lobby !== "1" &&
            consoleTravelReady() &&
            /^\/games\/[a-z0-9_-]+\/?(?:[?#]|$)/i.test(call.href) &&
            call.players === 0 &&
            Number.isFinite(at) &&
            now - at < NOTICE_MS
        ) {
            // The notice runs over the motion, never before it. Keep the
            // call unanswered until navigation so Stay and a replacement
            // call can still cancel the same live cover.
            const request = new AbortController();
            trip.current = request;
            timer = setTimeout(() => {
                let committed = false;
                const stayUntil = leads ? 0 : now + NOTICE_MS;
                const enter = async (href: string) => {
                    if (committed || request.signal.aborted) return false;
                    committed = true;
                    return answer() && join(href);
                };
                const launch = launchConsoleGame(call.href, enter, {
                    startAt: Math.min(at, now) + PARTY_LEAD_MS,
                    stayUntil,
                    signal: request.signal,
                    onCancel: () => {
                        request.abort();
                        answer();
                    },
                });
                void Promise.resolve(launch)
                    .catch(() => false)
                    .then(() => {
                        if (committed || request.signal.aborted) return;
                        // A changing avatar or a lost stage can retire a
                        // cover without ever invoking its route. Keep the
                        // visitor's choice and finish the original trip.
                        const wait = stayUntil - performance.now();
                        if (wait > 0)
                            timer = setTimeout(
                                () => void enter(call.href),
                                wait
                            );
                        else void enter(call.href);
                    });
            }, 0);
        } else usual();
        return () => {
            clearTimeout(timer);
            trip.current?.abort();
        };
        // One trip per call: what renders around it changes nothing.
    }, [call.id]);
    if (leads || returnTarget(call.destination)) return null;
    return createPortal(
        <Notice role="status" data-party-call="">
            <p>
                {t("Your party is going to {title}.", {
                    title: call.destination.title,
                })}
            </p>
            <ActionButton
                $shape="pill"
                onClick={() => {
                    trip.current?.abort();
                    answer();
                }}
            >
                {t("Stay here")}
            </ActionButton>
        </Notice>,
        document.body
    );
}

const Notice = styled.aside`
    ${promptGlass}
    position: fixed;
    z-index: var(--zIndex-snackbar);
    /* The full-screen travel cover sits above normal notifications. */
    body:has([data-world-travel]) & {
        z-index: 2147483101;
    }
    top: calc(env(safe-area-inset-top) + 16px);
    left: 50%;
    display: flex;
    gap: 12px;
    align-items: center;
    box-sizing: border-box;
    width: max-content;
    max-width: calc(100vw - 32px);
    padding: 8px 8px 8px 18px;
    border-radius: ${base.radius.panel}px;
    font-size: ${base.font.size.body}px;
    transform: translateX(-50%);
    p {
        min-width: 0;
        margin: 0;
        overflow-wrap: anywhere;
    }
    button {
        flex: none;
    }
`;
