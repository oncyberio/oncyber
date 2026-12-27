import {
    useEffect,
    useMemo,
    useRef,
    useSyncExternalStore,
    type RefObject,
} from "react";
import {
    createGameInputHost,
    focusGameChat,
    type GameKeyIntent,
} from "../contract/gameInput";
import { readGameMessage } from "../contract/gameContract";
import { soundStore } from "../contract/gameAudio";
import { toggleSound } from "@features/sound/soundKey";
import { lookInverted } from "../../../../games/runtime/src/pad";
import {
    hapticsEnabled,
    rumble,
    stopRumble,
} from "../../../../games/runtime/src/rumble";
import { readPadEffects } from "../../../../games/runtime/src/padEffects";
import type { PadMotion } from "../../../../games/runtime/src/padMotion";
import {
    askForMenu,
    focusDock,
    focusedDock,
} from "@features/controller/pagePad";
import {
    clearGameButtons,
    controllerGameButtons,
    controllerGameControls,
    controllerPanelShown,
    controllerRemapOpen,
    offerGameButtons,
    offerGameControls,
    setControllerRemapOpen,
    setGameButtons,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { pendingWorldTravel } from "@utils/nativeWorldTravel";
import { useOncyberMenuOpen } from "@features/oncyber-menu/menuPlace";
import { joyConLink } from "@features/controller/joyConLink";
import { padHardware } from "@features/controller/padHardware";
import { gamePauseHeld, holdGamePause } from "../contract/gamePause";

/** The dock owns navigation and audio. Escape stays with the browser. */
export default function GameInputLayer({
    game,
    frame,
    send,
    fromGame,
    onChat,
    muteMicrophone,
    choosingAvatar,
    tabToChat,
    panelOpen,
    menuPauses,
    onHands,
}: {
    /** The Oncyber menu pauses the game too; never in a place others share. */
    menuPauses?: boolean;
    /** Which shortcuts of the page's this game hands over (`gameInput.ts`). */
    onHands?: (shortcuts: readonly string[]) => void;
    choosingAvatar?: boolean;
    tabToChat?: boolean;
    panelOpen?: boolean;
    game: string;
    frame: RefObject<HTMLIFrameElement>;
    send: (message: object) => void;
    fromGame: (event: MessageEvent) => boolean;
    /** Enter: open the page's chat, when it is closed. */
    onChat?: () => void;
    muteMicrophone?: () => void;
}) {
    const intent = useRef<(intent: GameKeyIntent) => void>(() => {});
    const mic = useRef(muteMicrophone);
    mic.current = muteMicrophone;
    const sendRef = useRef(send);
    sendRef.current = send;
    const hands = useRef(onHands);
    hands.current = onHands;
    const allowTab = useRef(false);
    allowTab.current = !!tabToChat && !choosingAvatar && !panelOpen;
    const host = useMemo(
        () =>
            createGameInputHost({
                game,
                send,
                tabToChat: () => allowTab.current && !gamePauseHeld(),
                get muteMicrophone() {
                    return mic.current;
                },
                // Only when nothing else on the page took the focus.
                focusGame: () => {
                    const active = document.activeElement;
                    if (!active || active === document.body)
                        frame.current?.focus();
                },
                intent: (next) => intent.current(next),
                hands: (shortcuts) => hands.current?.(shortcuts),
            }),
        [game]
    );
    useEffect(() => {
        if (!choosingAvatar) return;
        host.hold("avatar");
        return () => host.release("avatar");
    }, [host, choosingAvatar]);

    const oncyberMenu = useOncyberMenuOpen();
    const menuUp = oncyberMenu || !!panelOpen;
    useEffect(() => {
        if (!menuUp) return;
        host.hold("menu");
        return () => host.release("menu");
    }, [host, menuUp]);

    const padPanel = useSyncExternalStore(
        subscribeControllerSettings,
        () => controllerPanelShown() || controllerRemapOpen(),
        () => false
    );
    useEffect(() => {
        if (!padPanel) return;
        host.hold("controller");
        return () => host.release("controller");
    }, [host, padPanel]);

    // The Oncyber menu is the pause button (docs/games/controllers.md): the
    // game pauses under it, however it was opened, and stays paused under
    // whatever it leads to, until every panel is closed. The dock's panels
    // opened any other way leave the world running.
    const resume = useRef<(() => void) | null>(null);
    const anyPanel = padPanel || menuUp;
    useEffect(() => {
        if (anyPanel) {
            if (menuPauses && oncyberMenu) resume.current ??= holdGamePause();
            return;
        }
        // One panel leads to the next: the menu closes as More opens.
        const timer = setTimeout(() => {
            resume.current?.();
            resume.current = null;
        }, 120);
        return () => clearTimeout(timer);
    }, [anyPanel, oncyberMenu, menuPauses]);
    useEffect(
        () => () => {
            resume.current?.();
            resume.current = null;
        },
        []
    );

    intent.current = (next) => {
        if (next === "mute") {
            toggleSound();
        } else if (next === "menu") {
            askForMenu();
        } else if (next === "dock") {
            if (panelOpen || choosingAvatar) return;
            // What to do after a match, while it is up; the dock otherwise.
            const after = document.querySelector<HTMLElement>(
                "[data-page-actions] button:not([disabled])"
            );
            if (after) after.focus();
            else if (!focusDock()) return;
            void rumble("tap");
            // The game's buttons wait while the panel has them.
            host.hold("dock");
            const left = () =>
                setTimeout(() => {
                    if (focusedDock()) return;
                    document.removeEventListener("focusout", left);
                    clearInterval(gone);
                    host.release("dock");
                });
            document.addEventListener("focusout", left);
            // A button that goes while focused may leave without a word.
            const gone = setInterval(left, 500);
        } else if (
            !choosingAvatar &&
            !panelOpen &&
            !gamePauseHeld() &&
            !document.querySelector('dialog[open], [aria-modal="true"]')
        ) {
            onChat?.();
            focusGameChat(document);
        }
    };

    useEffect(() => {
        // A build from before the sound channel still hears `muted`.
        const mirror = (tell: boolean) => {
            const { muted } = soundStore().get();
            host.setMuted(muted, tell);
        };
        mirror(false);
        const unsubscribe = soundStore().subscribe(() => mirror(true));
        // A game starts with vibration on and look the usual way round: it
        // hears only a change from that.
        const START = "true:false";
        let ready = false,
            told = START;
        const tellHaptics = () => {
            const enabled = hapticsEnabled(),
                invertLook = lookInverted();
            const now = `${enabled}:${invertLook}`;
            if (!ready || now === told) return;
            told = now;
            // The page's sender puts it in the form the game speaks.
            sendRef.current({ type: `${game}:haptics`, enabled, invertLook });
        };
        const stopHaptics = subscribeControllerSettings(tellHaptics);
        // The buttons the visitor chose for this game, kept by the page.
        let layoutTold = controllerGameButtons()?.layout;
        const tellLayout = (ask = false) => {
            const layout = controllerGameButtons()?.layout;
            if (!ask && layout === layoutTold) return;
            layoutTold = layout;
            sendRef.current({
                type: `${game}:pad-layout`,
                layout: layout ?? {},
                ...(ask ? { ask } : {}),
            });
        };
        let remapping = controllerRemapOpen();
        const stopLayout = subscribeControllerSettings(() => {
            tellLayout();
            const was = remapping;
            remapping = controllerRemapOpen();
            if (was && !remapping)
                sendRef.current({ type: `${game}:pad-layout`, closed: true });
        });
        // How the Joy-Cons move, for as long as the game asks.
        let stopMotion: (() => void) | undefined;
        const tellMotion = (on: boolean) => {
            stopMotion?.();
            stopMotion = undefined;
            if (!on) return;
            const send = (motion: PadMotion) =>
                sendRef.current({ type: `${game}:pad-motion`, ...motion });
            // An answer at once, so the game stops asking.
            send({});
            stopMotion = joyConLink.read((motion) => {
                if (!gamePauseHeld()) send(motion);
            });
        };
        let releaseArrival: (() => void) | undefined;
        const receive = (event: MessageEvent) => {
            if (!fromGame(event)) return;
            const data = event.data;
            const kind = readGameMessage(data?.type, game)?.kind;
            if (host.receive(kind, data)) return;
            // Older sports can open the party picker as soon as they hear
            // entered. Hold only input, so the world keeps drawing the rise.
            if (kind === "arrival-ready" && !data.homeRise && !releaseArrival) {
                const trip = pendingWorldTravel();
                if (
                    trip?.standing &&
                    (!trip.fromHome || trip.fromHome.game === game)
                ) {
                    host.hold("arrival");
                    releaseArrival = () => host.release("arrival");
                    void Promise.race([trip.standing, trip.done]).then(
                        releaseArrival
                    );
                }
            }
            if (kind === "pad-effects") {
                void padHardware.play(readPadEffects(data));
                return;
            }
            if (kind === "pad-motion") {
                tellMotion(data.on === true);
                return;
            }
            if (kind === "pad-layout") {
                if (data.map) offerGameButtons(game, data.map);
                if (data.controls) offerGameControls(data.controls);
                if (data.layout) setGameButtons(data.layout);
                if (data.open === true) setControllerRemapOpen(true);
                return;
            }
            // The game just loaded: tell it where things stand.
            if (kind === "ready") {
                ready = true;
                told = START;
                tellHaptics();
                // Its offer came before this page was listening.
                if (!controllerGameButtons() || !controllerGameControls())
                    tellLayout(true);
                // None, until this build says so. An older one never will.
                hands.current?.([]);
                host.sync();
            }
        };
        window.addEventListener("message", receive);
        const stops = [host.watch(document)];
        // Inside the lobby, its chat is the page's chat too.
        try {
            if (window.parent !== window && window.parent.document)
                stops.push(host.watch(window.parent.document, { keys: false }));
        } catch {
            /* another origin's page: nothing to watch */
        }
        return () => {
            window.removeEventListener("message", receive);
            releaseArrival?.();
            // The next game hasn't said yet.
            hands.current?.([]);
            unsubscribe();
            stopHaptics();
            stopLayout();
            clearGameButtons();
            stopMotion?.();
            // The page and the game have separate runtime instances. Stop
            // ordinary motors here as well as WebHID triggers and lights.
            stopRumble();
            void padHardware.reset();
            stops.forEach((stop) => stop());
        };
    }, [host]);

    return null;
}
