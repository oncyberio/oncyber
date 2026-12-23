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
import { hapticsEnabled } from "../../../../games/runtime/src/rumble";
import { readPadEffects } from "../../../../games/runtime/src/padEffects";
import { pressStart } from "@features/controller/pagePad";
import {
    controllerPanelOpen,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { padHardware } from "@features/controller/padHardware";
import { gamePauseHeld } from "../contract/gamePause";

/** The dock owns navigation and audio. Escape stays with the browser. */
export default function GameInputLayer({
    game,
    frame,
    send,
    fromGame,
    onChat,
    choosingAvatar,
    tabToChat,
    panelOpen,
}: {
    choosingAvatar?: boolean;
    tabToChat?: boolean;
    panelOpen?: boolean;
    game: string;
    frame: RefObject<HTMLIFrameElement>;
    send: (message: object) => void;
    fromGame: (event: MessageEvent) => boolean;
    /** Enter: open the page's chat, when it is closed. */
    onChat?: () => void;
}) {
    const intent = useRef<(intent: GameKeyIntent) => void>(() => {});
    const sendRef = useRef(send);
    sendRef.current = send;
    const allowTab = useRef(false);
    allowTab.current = !!tabToChat && !choosingAvatar && !panelOpen;
    const host = useMemo(
        () =>
            createGameInputHost({
                game,
                send,
                tabToChat: () => allowTab.current && !gamePauseHeld(),
                // Only when nothing else on the page took the focus.
                focusGame: () => {
                    const active = document.activeElement;
                    if (!active || active === document.body)
                        frame.current?.focus();
                },
                intent: (next) => intent.current(next),
            }),
        [game]
    );
    useEffect(() => {
        if (!choosingAvatar) return;
        host.hold("avatar");
        return () => host.release("avatar");
    }, [host, choosingAvatar]);

    useEffect(() => {
        if (!panelOpen) return;
        host.hold("menu");
        return () => host.release("menu");
    }, [host, panelOpen]);

    const padPanel = useSyncExternalStore(
        subscribeControllerSettings,
        controllerPanelOpen,
        () => false
    );
    useEffect(() => {
        if (!padPanel) return;
        host.hold("controller");
        return () => host.release("controller");
    }, [host, padPanel]);

    intent.current = (next) => {
        if (next === "mute") {
            toggleSound();
        } else if (next === "menu") {
            pressStart();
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
        // A game starts with vibration on: it hears only a change from that.
        let ready = false,
            told = true;
        const tellHaptics = () => {
            const enabled = hapticsEnabled();
            if (!ready || enabled === told) return;
            told = enabled;
            // The page's sender puts it in the form the game speaks.
            sendRef.current({ type: `${game}:haptics`, enabled });
        };
        const stopHaptics = subscribeControllerSettings(tellHaptics);
        const receive = (event: MessageEvent) => {
            if (!fromGame(event)) return;
            const data = event.data;
            const kind = readGameMessage(data?.type, game)?.kind;
            if (host.receive(kind, data)) return;
            if (kind === "pad-effects") {
                void padHardware.play(readPadEffects(data));
                return;
            }
            // The game just loaded: tell it where things stand.
            if (kind === "ready") {
                ready = told = true;
                tellHaptics();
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
            unsubscribe();
            stopHaptics();
            // A game's trigger feel and light never outlive the game.
            void padHardware.reset();
            stops.forEach((stop) => stop());
        };
    }, [host]);

    return null;
}
