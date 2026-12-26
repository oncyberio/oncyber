import {
    HeldActions,
    InputGate,
    KEY_MESSAGES,
    MENU_KEY,
    RESERVED_KEYS,
    PAGE_CHORDS,
    isPageChord,
    type KeyBindings,
} from "./keys.ts";
import { dpadSpare } from "./devices.ts";
import { activePad, connectedPads, setLookInverted } from "./pad.ts";
import { cleanLayout, type PadPresetInput } from "./padLayout.ts";
import { linkPadLayout, PAD_LAYOUT_MESSAGE } from "./padLink.ts";
import { padMenuActive } from "./padMenu.ts";
import {
    padOwner,
    PLAYERS_MESSAGE,
    readPadPlayers,
    setPadPlayers,
} from "./players.ts";
import { takeUiControl } from "./uiControls.ts";
import { pauseRumble, RUMBLE_MESSAGES, setHapticsEnabled } from "./rumble.ts";

/**
 * Pad buttons the page owns, like its keys: Start (Options, Menu) opens
 * the Oncyber menu, and d-pad down steps onto its bottom panel. A game
 * that already binds Start keeps it; one that needs the d-pad (an action
 * with no other button) keeps that, and a menu open in the game uses it.
 */
export const RESERVED_PAD_BUTTONS: Readonly<Record<string, "menu" | "dock">> =
    Object.freeze({ "button-start": "menu", "dpad-down": "dock" });
/** game -> page: `{ button }`, a reserved pad button was pressed in the game. */
export const PAD_MESSAGE = "pad";

/**
 * The one place a game's keyboard is read. A game calls `bindPageKeys` with
 * the actions it declared in game.json and gets them back as
 * `action(name, value)`; it adds no key listeners of its own. Keys the page
 * reserves are handed to the page. While the visitor types in the page or a
 * page menu is open the game gets `paused(reason)`, no actions, and then
 * `resumed()`. See docs/games/keys-focus.md.
 */
export interface PageKeysOptions {
    /** The game's id: without `prefix`, messages are `<game>:<kind>`. */
    game: string;
    /**
     * The message prefix. A game on the one contract passes
     * `GAME_MESSAGE_PREFIX` (contract.ts), so its messages are
     * `oncyber:game:<kind>`; a build from before the contract leaves it out.
     */
    prefix?: string;
    /** The declared actions (game.json `runtime.input`, or `input`). */
    input: KeyBindings;
    /** Optional plain Tab shortcut on the game surface. Return undefined
     * for native traversal or "action" to use the declared Tab binding. */
    tabShortcut?(): "chat" | "action" | undefined;
    /** A declared action went down (1) or up (0). Never called while paused. */
    action(name: string, value: number): void;
    /** Input paused: every held action was already released with `action(name, 0)`. */
    paused?(reason: string): void;
    resumed?(): void;
    /**
     * The page turned sound off or on. Only for a build from before the
     * sound output (audio.ts), which hears the same setting as `audio`.
     */
    muted?(muted: boolean): void;
    /**
     * Controller layouts to offer beside the game's own, where the player
     * changes the buttons (docs/games/controllers.md):
     * `[{ label: "Classic", buttons: { shoot: "button-x" } }]`.
     */
    padPresets?: readonly PadPresetInput[];
    /** Facts for checks, e.g. `{ position: [x, y, z] }`. */
    probe?(): unknown;
    /** Where the page is. A nested UI frame passes its own relay (see `relayPageKeys`). */
    post?(message: object): void;
    /** Test seams. */
    window?: Window;
    document?: Document;
}

export interface PageKeys {
    readonly paused: boolean;
    /** Pause from inside the game (its own modal). Same gate as the page's. */
    hold(reason: string): void;
    release(reason: string): void;
    /**
     * Take the pointer lock through here, never with requestPointerLock
     * directly: the lock is given up while input is paused and taken back
     * on the visitor's next click after it resumes.
     */
    lockPointer(element: Element): void;
    unlockPointer(): void;
    dispose(): void;
}

/** How long after the lock goes a hidden tab still counts as taking it. */
const RELOCK_GRACE_MS = 1000;

const typing = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    return (
        !!el &&
        typeof el.tagName === "string" &&
        (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
    );
};

export function bindPageKeys(options: PageKeysOptions): PageKeys {
    const win = options.window ?? window;
    const doc = options.document ?? win.document;
    const prefix = options.prefix ?? `${options.game}:`;
    const post =
        options.post ??
        ((message: object) => {
            if (win.parent !== win) win.parent.postMessage(message, "*");
        });
    const held = new HeldActions(options.input);
    let lockWanted: Element | null = null;
    let disposed = false;
    const letGo = () => {
        for (const action of held.releaseAll()) options.action(action, 0);
    };
    // The tab was hidden while the game held the lock: take it back when
    // the visitor returns to this frame, without waiting for a click.
    let relock = false;
    let unlockedAt = -Infinity;
    const gate = new InputGate({
        paused(reason) {
            relock = false;
            letGo();
            // The page needs the cursor for its menu or chat.
            if (doc.pointerLockElement) {
                doc.exitPointerLock?.();
            }
            options.paused?.(reason);
        },
        resumed() {
            options.resumed?.();
        },
    });
    const key = (event: KeyboardEvent) => {
        const pressed = event.type === "keydown";
        // Focus or the selected action can change before Tab is released.
        if (event.code === "Tab" && !pressed) {
            for (const [action, value] of held.key(event.code, false))
                options.action(action, value);
            return;
        }
        if (typing(event.target) || event.isComposing) return;
        if (event.code === "Tab") {
            const target = event.target as HTMLElement | null;
            if (
                gate.paused ||
                event.defaultPrevented ||
                event.keyCode === 229 ||
                event.shiftKey ||
                event.ctrlKey ||
                event.altKey ||
                event.metaKey ||
                !/^(BODY|HTML|CANVAS)$/.test(target?.tagName ?? "") ||
                doc.querySelector?.('dialog[open], [aria-modal="true"]')
            )
                return;
            // Keep existing declared bindings when no routing hook is supplied.
            const to = options.tabShortcut ? options.tabShortcut() : "action";
            if (to === "chat") {
                event.preventDefault();
                if (!event.repeat)
                    post({ type: prefix + KEY_MESSAGES.key, code: "Enter" });
                return;
            }
            if (to !== "action") return;
        }
        if (isPageChord(event)) {
            // The page's control panel: Cmd or Ctrl with one of its keys.
            event.preventDefault();
            if (pressed && !event.repeat)
                post({
                    type: prefix + KEY_MESSAGES.key,
                    code: event.code,
                    mod: true,
                });
            return;
        }
        // Most browsers consume Escape themselves. If the key reaches
        // the game, release capture locally and leave native dialogs alone.
        if (event.code === "Escape") {
            if (pressed && doc.pointerLockElement) doc.exitPointerLock?.();
            return;
        }
        if (
            Object.hasOwn(RESERVED_KEYS, event.code) &&
            // M with another modifier is the system's.
            !(
                RESERVED_KEYS[event.code] === "mute" &&
                (event.ctrlKey || event.metaKey || event.altKey)
            )
        ) {
            // Leave activation of focused controls and dialogs to the browser.
            if (
                event.defaultPrevented ||
                event.keyCode === 229 ||
                (event.target as Element | null)?.closest?.(
                    'button, a[href], summary, [role="button"], dialog[open], [aria-modal="true"]'
                )
            )
                return;
            // The page decides what its keys do, paused or not.
            event.preventDefault();
            if (pressed && !event.repeat)
                post({ type: prefix + KEY_MESSAGES.key, code: event.code });
            return;
        }
        // O opens the page's menu, as Start does, unless it is the game's.
        if (event.code === MENU_KEY && !held.bound(MENU_KEY)) {
            if (
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                event.shiftKey ||
                event.defaultPrevented ||
                event.keyCode === 229
            )
                return;
            event.preventDefault();
            if (pressed && !event.repeat)
                post({ type: prefix + KEY_MESSAGES.key, code: MENU_KEY });
            return;
        }
        if (
            !held.bound(event.code) ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
        ) {
            // A modifier chord is the browser's; let go of the key if it was down.
            if (!pressed)
                for (const [action, value] of held.key(event.code, false))
                    options.action(action, value);
            return;
        }
        event.preventDefault();
        if (gate.paused || (pressed && event.repeat)) return;
        for (const [action, value] of held.key(event.code, pressed))
            options.action(action, value);
    };
    // Focus left the frame: the key-up will never arrive.
    const blur = () => letGo();
    const message = (event: MessageEvent) => {
        if (event.source !== win.parent) return;
        const data = event.data;
        const type =
            typeof data?.type === "string" && data.type.startsWith(prefix)
                ? data.type.slice(prefix.length)
                : "";
        if (type === KEY_MESSAGES.input) {
            gate.set(
                data.paused === true,
                typeof data.reason === "string" ? data.reason : "page"
            );
            pauseRumble(data.paused === true);
            if (data.ask === true) tellHands();
        } else if (type === RUMBLE_MESSAGES.haptics) {
            setHapticsEnabled(data.enabled !== false, false);
            setLookInverted(data.invertLook === true);
        } else if (type === PLAYERS_MESSAGE)
            setPadPlayers(readPadPlayers(data.players));
        else if (type === PAD_LAYOUT_MESSAGE) buttons.receive(data);
        else if (type === KEY_MESSAGES.muted)
            options.muted?.(data.muted === true);
        else if (type === KEY_MESSAGES.probe) {
            let probe: unknown = null;
            try {
                probe = options.probe?.() ?? null;
            } catch {
                /* a failing probe reports nothing */
            }
            post({
                type: prefix + KEY_MESSAGES.state,
                paused: gate.paused,
                reason: gate.reason,
                held: held.held(),
                delivered: held.delivered,
                locked: !!doc.pointerLockElement,
                probe,
            });
        }
    };
    // A request for the lock that the browser has not answered yet.
    let asking = false;
    let askTimer: ReturnType<typeof setTimeout> | undefined;
    const answered = () => {
        asking = false;
        clearTimeout(askTimer);
    };
    const lockChange = () => {
        // A request can briefly drop a previous lock before it succeeds.
        // Native unlock never changes pause, focus or navigation.
        if (!doc.pointerLockElement) unlockedAt = Date.now();
        if (doc.pointerLockElement) {
            answered();
            // A control can take the cursor while a request is pending.
            if (!lockWanted || gate.paused) doc.exitPointerLock?.();
        }
    };
    // Browsers only grant the lock on a gesture, so take it back on the
    // first click after input resumes.
    const pointerDown = () => {
        relock = false;
        if (
            lockWanted &&
            !gate.paused &&
            !doc.pointerLockElement &&
            lockWanted.isConnected !== false
        )
            request(lockWanted);
    };
    // One request at a time. A game that calls lockPointer from its own
    // pointerdown is asked for again by the listener below in the same
    // click, and two requests make Chrome drop the lock for a moment
    // between them.
    const request = (element: Element) => {
        if (asking) return;
        asking = true;
        try {
            const result = (element as any).requestPointerLock?.();
            if (result && typeof result.then === "function")
                result.then(answered, answered);
            // No promise (an older browser): the lock change or error
            // answers, and so does a second with neither.
            else askTimer = setTimeout(answered, 1000);
        } catch {
            /* not allowed right now; the next click asks again */
            answered();
        }
    };
    // Browsers drop the lock just before the tab hides, with no key event,
    // so a lock held a moment ago counts. Escape never hides the tab.
    const visibility = () => {
        if (doc.hidden === true) {
            relock =
                !!lockWanted &&
                !gate.paused &&
                (!!doc.pointerLockElement ||
                    Date.now() - unlockedAt < RELOCK_GRACE_MS);
            return;
        }
        back();
    };
    // Chrome grants a request with no click when the frame gets focus back
    // after the tab was shown again; one that is refused waits for a click.
    const back = () => {
        if (!relock || doc.hidden === true || doc.hasFocus?.() === false)
            return;
        relock = false;
        if (
            lockWanted &&
            !gate.paused &&
            !doc.pointerLockElement &&
            lockWanted.isConnected !== false
        )
            request(lockWanted);
    };
    // The player's own buttons: the page keeps them, and draws the screen.
    const buttons = linkPadLayout({
        game: options.game,
        input: (options.input ?? {}) as any,
        presets: options.padPresets,
        post: (message) =>
            post({ type: prefix + PAD_LAYOUT_MESSAGE, ...message }),
        hold: () => gate.hold("controller"),
        release: () => gate.release("controller"),
    });
    // Start and d-pad down are the page's, as M is: hand them over.
    let startHeld = false,
        downHeld = false,
        padFrame = 0;
    // A menu open in the game has the d-pad meanwhile.
    const handsDown = () => pageDpad && !padMenuActive();
    // The page draws a shortcut only where it works: it asks which of these
    // the game hands over, and hears of a change.
    let toldDown: boolean | null = null;
    const tellHands = () => {
        toldDown = handsDown();
        post({
            type: prefix + KEY_MESSAGES.key,
            hands: [
                ...(held.bound(MENU_KEY) ? [] : [MENU_KEY]),
                ...(toldDown ? ["dpad-down"] : []),
            ],
        });
    };
    const watchPad = () => {
        if (disposed) return;
        padFrame = win.requestAnimationFrame(watchPad);
        const pad = activePad();
        // Whoever is playing can open the menu.
        const pressed = connectedPads().some(
            (one, i) =>
                one.buttons[9]?.pressed &&
                padOwner((one as { index?: number }).index ?? i) !== null
        );
        if (pressed && !startHeld && !ownStart)
            post({ type: prefix + PAD_MESSAGE, button: "button-start" });
        startHeld = pressed;
        const down = !!pad?.buttons[13]?.pressed;
        if (down && !downHeld && !gate.paused && handsDown())
            post({ type: prefix + PAD_MESSAGE, button: "dpad-down" });
        downHeld = down;
        if (toldDown !== null && toldDown !== handsDown()) tellHands();
    };
    const pageDpad = dpadSpare((options.input ?? {}) as any);
    const ownStart = Object.values(options.input ?? {}).some((binding) =>
        ([] as unknown[])
            .concat(binding?.gamepad ?? [])
            .includes("button-start")
    );
    if (
        typeof (win.navigator as any)?.getGamepads === "function" &&
        typeof win.requestAnimationFrame === "function"
    )
        padFrame = win.requestAnimationFrame(watchPad);
    win.addEventListener("keydown", key);
    win.addEventListener("keyup", key);
    win.addEventListener("focus", back);
    doc.addEventListener("visibilitychange", visibility);
    win.addEventListener("blur", blur);
    win.addEventListener("message", message);
    win.addEventListener("pointerdown", pointerDown);
    doc.addEventListener("pointerlockchange", lockChange);
    doc.addEventListener("pointerlockerror", answered);
    return {
        get paused() {
            return gate.paused;
        },
        hold: (reason) => gate.hold(reason),
        release: (reason) => gate.release(reason),
        lockPointer(element) {
            lockWanted = element;
            if (!gate.paused) request(element);
        },
        unlockPointer() {
            lockWanted = null;
            relock = false;
            if (doc.pointerLockElement) {
                doc.exitPointerLock?.();
            }
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            letGo();
            buttons.dispose();
            setPadPlayers([]);
            win.cancelAnimationFrame?.(padFrame);
            win.removeEventListener("keydown", key);
            win.removeEventListener("keyup", key);
            win.removeEventListener("focus", back);
            doc.removeEventListener("visibilitychange", visibility);
            win.removeEventListener("blur", blur);
            win.removeEventListener("message", message);
            win.removeEventListener("pointerdown", pointerDown);
            doc.removeEventListener("pointerlockchange", lockChange);
            doc.removeEventListener("pointerlockerror", answered);
            answered();
        },
    };
}

/** What `bindSessionKeys` needs from a `RuntimeSession`. */
interface KeySession {
    phase: string;
    action(action: string, value?: number): void;
    setInputPaused(paused: boolean, reason?: string): void;
    inspect(): unknown;
}

/** For games on the lifecycle: keys drive the session's declared actions. */
export function bindSessionKeys(
    session: KeySession,
    /**
     * `paused` and `resumed` run after the session's input has stopped or
     * started again: a game whose solo play stands still while the visitor
     * types holds its one pause there (pausing.ts, reason "input").
     */
    options: Omit<PageKeysOptions, "action" | "probe"> &
        Partial<Pick<PageKeysOptions, "probe">>
): PageKeys {
    // The picker holds controls but keeps the world and sound running.
    // Only release a clock pause if this binding actually asked for one.
    let clockHold = false;
    return bindPageKeys({
        probe: () => session.inspect(),
        ...options,
        action(name, value) {
            if (session.phase !== "entered") return;
            // A button on screen with this action takes the press.
            if (takeUiControl(name, value)) return;
            session.action(name, value);
        },
        paused(reason) {
            session.setInputPaused(true, reason);
            clockHold = reason !== "avatar";
            if (clockHold) options.paused?.(reason);
        },
        resumed() {
            session.setInputPaused(false);
            if (clockHold) options.resumed?.();
            clockHold = false;
        },
    });
}

/**
 * For a game whose interface is a nested frame: passes that frame's
 * reserved keys up to the page and the page's pause and sound state down.
 * In the nested frame, call `bindPageKeys` as usual.
 */
export function relayPageKeys(
    frame: HTMLIFrameElement,
    game: string,
    win: Window = window,
    /** A game on the one contract passes `GAME_MESSAGE_PREFIX`. */
    prefix = `${game}:`
) {
    const down = new Set(
        [
            KEY_MESSAGES.input,
            KEY_MESSAGES.muted,
            RUMBLE_MESSAGES.haptics,
            PAD_LAYOUT_MESSAGE,
            PLAYERS_MESSAGE,
        ].map((kind) => prefix + kind)
    );
    const relay = (event: MessageEvent) => {
        const type = event.data?.type;
        if (typeof type !== "string") return;
        if (event.source === frame.contentWindow) {
            if (win.parent === win) return;
            if (type === prefix + PAD_MESSAGE) {
                if (Object.hasOwn(RESERVED_PAD_BUTTONS, event.data.button))
                    win.parent.postMessage(
                        { type, button: event.data.button },
                        "*"
                    );
                return;
            }
            if (type !== prefix + KEY_MESSAGES.key) return;
            const { code, mod, hands } = event.data;
            if (Array.isArray(hands))
                win.parent.postMessage(
                    {
                        type,
                        hands: [MENU_KEY, "dpad-down"].filter((one) =>
                            hands.includes(one)
                        ),
                    },
                    "*"
                );
            else if (mod === true && Object.hasOwn(PAGE_CHORDS, code))
                win.parent.postMessage({ type, code, mod: true }, "*");
            else if (
                mod !== true &&
                (code === MENU_KEY ||
                    (Object.hasOwn(RESERVED_KEYS, code) &&
                        RESERVED_KEYS[code] !== "unlock"))
            )
                win.parent.postMessage({ type, code }, "*");
        } else if (
            event.source === win.parent &&
            win.parent !== win &&
            down.has(type)
        ) {
            frame.contentWindow?.postMessage(
                {
                    type,
                    paused: event.data.paused === true,
                    reason: String(event.data.reason ?? "page").slice(0, 24),
                    muted: event.data.muted === true,
                    ...(event.data.ask === true ? { ask: true } : {}),
                    ...(type === prefix + RUMBLE_MESSAGES.haptics
                        ? {
                              enabled: event.data.enabled !== false,
                              invertLook: event.data.invertLook === true,
                          }
                        : {}),
                    ...(type === prefix + PAD_LAYOUT_MESSAGE
                        ? { layout: cleanLayout(event.data.layout) }
                        : {}),
                    ...(type === prefix + PLAYERS_MESSAGE
                        ? { players: readPadPlayers(event.data.players) }
                        : {}),
                },
                "*"
            );
        }
    };
    win.addEventListener("message", relay);
    return () => win.removeEventListener("message", relay);
}
