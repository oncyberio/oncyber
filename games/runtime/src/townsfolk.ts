import { GAME_MESSAGE_PREFIX } from "./contract.ts";
import { pageOrigin } from "./pageOrigin.ts";

export type Attitude = "idle" | "listening" | "thinking" | "speaking";

/** One entry in game.json's npcs array. Only the id is needed at runtime. */
export type NpcDefinition = {
    id: string;
    name: string;
    avatar?: string;
    personality: string;
    knowledge: string;
    /** Spoken replies are off unless explicitly enabled. */
    voice?: boolean;
    role?: string;
    lines?: string[];
};

export function isNpcId(value: unknown): value is string {
    return typeof value === "string" && /^[a-z][a-z0-9-]{0,23}$/.test(value);
}

/** The page sends a gesture on the first beat of a line. */
const gestures = [
    "wave",
    "point",
    "shrug",
    "nod",
    "shake",
    "laugh",
    "think",
    "bow",
    "welcome",
    "thumbs",
] as const;
export type NpcGesture = (typeof gestures)[number];

/** Discrete, non-identifying observations, never an instruction or text. */
export type CharacterFocus = {
    /** The game already renders this person's name at the offered point. */
    inWorldTag?: boolean;
    /** Width of the single in-world conversation target in label ems. */
    talkWidth?: number;
    facing?: boolean;
    activity?: string;
    pixelsPerMetre?: number;
};

/** Offer a visible character to the page. Only acting cues come back. */
export function connectTownsfolk(
    options: { window?: Window; redraw?: () => void } = {}
) {
    const win = options.window ?? window;
    const origin = pageOrigin(win.location);
    let cast = "",
        x = 0,
        y = 0,
        last = -Infinity;
    let phase: Attitude = "idle",
        beat = 0;
    let gesture: NpcGesture | undefined;
    let closed = false,
        bubbleVisible = false;
    let focus: CharacterFocus = {};
    function cue(event: MessageEvent) {
        const d = event.data;
        if (
            closed ||
            !cast ||
            event.source !== win.parent ||
            event.origin !== origin ||
            d?.type !== GAME_MESSAGE_PREFIX + "character-cue" ||
            d.cast !== cast
        )
            return;
        if (!["idle", "listening", "thinking", "speaking"].includes(d.phase))
            return;
        phase = d.phase;
        bubbleVisible = d.bubble === true;
        gesture =
            phase === "speaking" && gestures.includes(d.gesture)
                ? d.gesture
                : undefined;
        if (phase === "speaking" && d.beat === true) beat++;
        options.redraw?.();
    }
    if (win.parent !== win) win.addEventListener("message", cue);
    function offer(
        id = "",
        left = 0,
        top = 0,
        observed: CharacterFocus = {},
        open = false
    ) {
        if (closed || win.parent === win) return;
        const now = performance.now();
        if (
            id === cast &&
            !open &&
            (!id ||
                (observed.inWorldTag === focus.inWorldTag &&
                    observed.talkWidth === focus.talkWidth &&
                    observed.facing === focus.facing &&
                    observed.activity === focus.activity &&
                    (now - last < 40 ||
                        (now - last < 1000 &&
                            Math.abs(left - x) * win.innerWidth < 1 &&
                            Math.abs(top - y) * win.innerHeight < 1))))
        )
            return;
        if (id !== cast) {
            phase = "idle";
            beat = 0;
            gesture = undefined;
            bubbleVisible = false;
        }
        focus = {
            inWorldTag: observed.inWorldTag,
            ...(observed.talkWidth !== undefined && {
                talkWidth: observed.talkWidth,
            }),
            facing: observed.facing,
            activity: observed.activity,
            pixelsPerMetre: observed.pixelsPerMetre,
        };
        cast = id;
        x = left;
        y = top;
        last = now;
        win.parent.postMessage(
            {
                type: GAME_MESSAGE_PREFIX + "character-near",
                cast,
                x,
                y,
                open,
                ...focus,
            },
            origin
        );
    }
    return {
        offer,
        get phase() {
            return phase;
        },
        get bubbleVisible() {
            return bubbleVisible;
        },
        get beat() {
            return beat;
        },
        get gesture() {
            return gesture;
        },
        open() {
            if (cast && focus.facing !== false) offer(cast, x, y, focus, true);
        },
        dispose() {
            offer();
            closed = true;
            win.removeEventListener("message", cue);
        },
    };
}

export type NpcOptions = {
    /** Maximum distance in the game's units. Defaults to 3. */
    range?: number;
    redraw?: () => void;
    window?: Window;
};

/** One visible actor. Omit occluded actors and those behind the camera. */
export type NpcView = {
    /** Projected label centre as viewport fractions from the top left. */
    x: number;
    y: number;
    distance: number;
    facing: boolean;
    /** Set when drawing your own tag, e.g. with createCharacterTag. */
    inWorldTag?: boolean;
    talkWidth?: number;
    pixelsPerMetre?: number;
};

type NpcRef = NpcDefinition | Pick<NpcDefinition, "id">;
export type NpcCandidate = NpcView & { id: string };

/**
 * Connect one game.json character to the page. Call update each frame,
 * open on a talk action, leave when hidden, and dispose on exit.
 *
 *     const guide = npc({ id: "guide" });
 *     guide.update({ distance, facing, x, y });
 */
export function npc(definition: NpcRef, options: NpcOptions = {}) {
    const id = definition.id;
    return npcLink([definition], options, (view: NpcView) => [{ ...view, id }]);
}

/**
 * Use one connection for the whole cast. Supply all visible candidates in
 * one update. The nearest faced actor wins, keeping the current one on ties.
 * Read focused to apply the acting cues to that actor alone.
 */
export function npcs(definitions: readonly NpcRef[], options: NpcOptions = {}) {
    return npcLink(
        definitions,
        options,
        (views: readonly NpcCandidate[]) => views
    );
}

const positive = (value: number | undefined) =>
    value !== undefined && Number.isFinite(value) && value > 0
        ? value
        : undefined;

function npcLink<T>(
    definitions: readonly NpcRef[],
    options: NpcOptions,
    views: (frame: T) => readonly NpcCandidate[]
) {
    const range = options.range ?? 3;
    if (!positive(range))
        throw new RangeError("NPC range must be a positive finite number");
    const ids = new Set<string>();
    for (const { id } of definitions) {
        if (!isNpcId(id)) throw new TypeError("Invalid NPC id");
        if (ids.has(id)) throw new TypeError("Duplicate NPC id");
        ids.add(id);
    }
    const link = connectTownsfolk(options);
    const win = options.window ?? window;
    let focused: string | undefined;
    let closed = false;
    function leave() {
        focused = undefined;
        link.offer();
    }
    function update(frame: T) {
        if (closed || win.parent === win) return;
        let best: NpcCandidate | undefined;
        for (const view of views(frame)) {
            if (
                !view ||
                !ids.has(view.id) ||
                !Number.isFinite(view.distance) ||
                view.distance < 0 ||
                view.distance > range ||
                !Number.isFinite(view.x) ||
                view.x < 0 ||
                view.x > 1 ||
                !Number.isFinite(view.y) ||
                view.y < 0 ||
                view.y > 1
            )
                continue;
            // Keep a conversation in reach during a glance away. A glance
            // alone can't select a new character or open the composer.
            if (view.facing !== true) {
                if (
                    !best &&
                    view.facing === false &&
                    view.id === focused &&
                    (link.phase !== "idle" || link.bubbleVisible)
                )
                    best = view;
                continue;
            }
            if (
                !best?.facing ||
                view.distance < best.distance ||
                (view.distance === best.distance && view.id === focused)
            )
                best = view;
        }
        if (!best) return leave();
        focused = best.id;
        // Never forward a definition, a raw view or a free-form activity.
        const { x, y, facing, inWorldTag, talkWidth, pixelsPerMetre } = best;
        link.offer("npc-" + focused, x, y, {
            facing,
            inWorldTag: inWorldTag === true,
            talkWidth: positive(talkWidth),
            pixelsPerMetre: positive(pixelsPerMetre),
        });
    }
    return {
        update,
        open: link.open,
        leave,
        get focused() {
            return focused;
        },
        get phase() {
            return link.phase;
        },
        get beat() {
            return link.beat;
        },
        get gesture() {
            return link.gesture;
        },
        get bubbleVisible() {
            return link.bubbleVisible;
        },
        dispose() {
            closed = true;
            focused = undefined;
            link.dispose();
        },
    };
}
