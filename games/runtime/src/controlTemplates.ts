import {
    actionPauses,
    gamepadBindings,
    leavesOnPress,
    parseGamepad,
    type DeviceInput,
} from "./devices.ts";
import { HOLD_MS } from "./padHold.ts";
import type { HapticName } from "./rumble.ts";

/**
 * The controls people expect, by kind of game, and a first layout for a
 * game that has none. The check prints what `suggestControls` finds, and
 * an agent shows it to the game's developer to confirm before writing it
 * into game.json. Readable version, with sources:
 * docs/games/controls-sheet.md. Pure: no DOM.
 */

export interface ControlRole {
    /** What the player does. */
    does: string;
    /** game.json gamepad names, the usual one first. */
    pad: readonly string[];
    /** Words an action's name may contain for this role. */
    words: readonly string[];
    /** Rumble that suits it, when something happens (never while idle). */
    haptic?: HapticName;
}
export interface ControlTemplate {
    label: string;
    /** Words in a game's name, tags or description that point here. */
    signs: readonly string[];
    roles: readonly ControlRole[];
}

const role = (
    does: string,
    pad: string | readonly string[],
    words: string,
    haptic?: HapticName
): ControlRole => ({
    does,
    pad: typeof pad === "string" ? [pad] : pad,
    words: words.split(" "),
    ...(haptic ? { haptic } : {}),
});

const jump = role("Jump", "button-a", "jump hop leap", "jump");
const interact = role(
    "Interact, pick up, talk",
    "button-x",
    "interact use pick pickup grab take open talk enter ride sit"
);
const crouch = role(
    "Crouch, sneak, roll",
    "button-b",
    "crouch sneak roll dodge slide duck"
);
const sprint = role("Sprint", "left-stick-press", "sprint run boost dash");
const map = role(
    "Map or list",
    "button-select",
    "map list roster scoreboard inventory"
);

export const CONTROL_TEMPLATES = {
    explore: {
        label: "Walking and exploring",
        signs: [
            "walk",
            "explore",
            "museum",
            "gallery",
            "park",
            "garden",
            "world",
            "story",
        ],
        roles: [
            jump,
            interact,
            role(
                "Run",
                ["right-trigger", "left-stick-press"],
                "run sprint dash"
            ),
            role(
                "Go back, let go",
                "button-b",
                "back cancel leave drop release exit"
            ),
            role(
                "Emote or special",
                "button-y",
                "emote wave dance special photo camera"
            ),
            map,
        ],
    },
    platformer: {
        label: "Platformer",
        signs: [
            "platformer",
            "platform",
            "climb",
            "jumping",
            "parkour",
            "obby",
        ],
        roles: [
            jump,
            role(
                "Run or attack (held while jumping)",
                "button-x",
                "run sprint attack hit punch throw",
                "hit"
            ),
            role(
                "Dash",
                ["right-trigger", "right-bumper"],
                "dash boost dodge roll",
                "hit"
            ),
            role("Crouch, slam", "button-b", "crouch duck slam pound", "heavy"),
            role("Interact", "button-y", "interact use pick grab talk open"),
        ],
    },
    shooter: {
        label: "Shooter",
        signs: ["shooter", "shoot", "fps", "gun", "blaster", "arena", "aim"],
        roles: [
            role("Fire", "right-trigger", "fire shoot attack", "hit"),
            role("Aim", "left-trigger", "aim zoom scope ads"),
            jump,
            role("Reload, interact", "button-x", "reload interact use pick"),
            role("Crouch, slide", "button-b", "crouch slide duck roll dodge"),
            role("Switch weapon", "button-y", "switch weapon swap next"),
            role(
                "Throw, grenade",
                "right-bumper",
                "throw grenade bomb",
                "heavy"
            ),
            role("Ability", "left-bumper", "ability special power skill"),
            sprint,
            role("Melee", "right-stick-press", "melee punch knife", "hit"),
            map,
        ],
    },
    action: {
        label: "Third-person action",
        signs: [
            "action",
            "adventure",
            "sword",
            "combat",
            "rpg",
            "quest",
            "boss",
        ],
        roles: [
            role(
                "Light attack",
                ["button-x", "right-bumper"],
                "attack slash hit punch strike light",
                "hit"
            ),
            role(
                "Heavy attack",
                ["button-y", "right-trigger"],
                "heavy smash strong",
                "heavy"
            ),
            jump,
            role("Dodge, roll", "button-b", "dodge roll evade dash"),
            role(
                "Block, guard",
                ["left-bumper", "left-trigger"],
                "block guard shield parry",
                "hit"
            ),
            role("Aim, focus", "left-trigger", "aim focus target"),
            role("Lock on", "right-stick-press", "lock lockon"),
            role("Interact", "button-x", "interact use pick talk open"),
            sprint,
            map,
        ],
    },
    racing: {
        label: "Racing and driving",
        signs: [
            "race",
            "racing",
            "racer",
            "rally",
            "drive",
            "driving",
            "car",
            "kart",
            "boat",
            "skate",
        ],
        roles: [
            role(
                "Accelerate",
                "right-trigger",
                "accelerate throttle gas drive go forward up"
            ),
            role(
                "Brake, reverse",
                "left-trigger",
                "brake reverse slow back down"
            ),
            role(
                "Handbrake, drift",
                ["button-a", "right-bumper"],
                "handbrake drift powerslide hop",
                "hit"
            ),
            role(
                "Boost, item",
                ["button-x", "left-bumper"],
                "boost nitro turbo item use",
                "heavy"
            ),
            role("Horn", "button-y", "horn honk", "tap"),
            role("Back on the track", "button-b", "reset respawn"),
            role(
                "Look back, change camera",
                "right-stick-press",
                "camera view look"
            ),
        ],
    },
    flight: {
        label: "Flying",
        signs: [
            "fly",
            "flying",
            "flight",
            "plane",
            "glide",
            "glider",
            "broom",
            "drone",
            "space ship",
        ],
        roles: [
            role(
                "Speed up",
                "right-trigger",
                "accelerate throttle boost forward faster"
            ),
            role("Slow down", "left-trigger", "brake slow slower"),
            role("Climb", "button-a", "climb rise up ascend jump"),
            role("Dive", "button-b", "dive descend down land"),
            role("Roll", ["right-bumper", "left-bumper"], "roll barrel bank"),
            role(
                "Action, throw",
                "button-x",
                "throw fire shoot action use catch",
                "hit"
            ),
        ],
    },
    football: {
        label: "Football (soccer)",
        signs: ["football", "soccer", "futsal", "street soccer"],
        roles: [
            role(
                "Pass; switch player in defence",
                "button-a",
                "pass short switch",
                "tap"
            ),
            role(
                "Shoot (hold for power)",
                "button-b",
                "shoot shot kick strike",
                "hit"
            ),
            role(
                "Lob or cross; slide tackle",
                "button-x",
                "lob cross slide",
                "hit"
            ),
            role("Through ball", "button-y", "through"),
            role("Sprint", "right-trigger", "sprint run"),
            role(
                "Close control, shield",
                "left-trigger",
                "shield control close jockey"
            ),
            role(
                "Finesse, second player",
                "right-bumper",
                "finesse press second"
            ),
            role("Switch player", "left-bumper", "switchplayer change"),
            role("Skill moves", ["right-stick-x"], "skill trick"),
        ],
    },
    court: {
        label: "Tennis, volleyball, basketball",
        signs: [
            "tennis",
            "padel",
            "volleyball",
            "basketball",
            "ace",
            "hoop",
            "badminton",
            "ping pong",
            "court",
        ],
        roles: [
            role(
                "Main shot, pass",
                "button-a",
                "hit shot swing pass serve flat",
                "hit"
            ),
            role(
                "Power shot, shoot",
                ["button-x", "button-b"],
                "smash power spike shoot topspin",
                "heavy"
            ),
            role("Slice, lob", ["button-y", "button-b"], "lob slice drop"),
            role("Jump, block", ["button-y", "button-a"], "jump block", "jump"),
            role("Sprint", "right-trigger", "sprint run dash"),
            role("Change player", "left-bumper", "switch change"),
        ],
    },
    fighting: {
        label: "Fighting",
        signs: [
            "fighting",
            "fighter",
            "brawl",
            "brawler",
            "boxing",
            "wrestle",
            "duel",
        ],
        roles: [
            role("Light punch", "button-x", "punch light jab", "hit"),
            role("Heavy punch", "button-y", "heavy strong uppercut", "heavy"),
            role("Light kick", "button-a", "kick", "hit"),
            role("Heavy kick", "button-b", "sweep roundhouse", "heavy"),
            role(
                "Block",
                ["left-bumper", "left-trigger"],
                "block guard",
                "hit"
            ),
            role("Throw", "right-bumper", "throw grab", "heavy"),
            role("Special", "right-trigger", "special super ultimate", "heavy"),
        ],
    },
    puzzle: {
        label: "Puzzle, board and cards",
        signs: [
            "puzzle",
            "chess",
            "checkers",
            "cards",
            "board",
            "match",
            "blocks",
            "sudoku",
            "word",
        ],
        roles: [
            role(
                "Pick, place, confirm",
                "button-a",
                "select pick place confirm drop play click",
                "select"
            ),
            role("Put back, cancel", "button-b", "cancel back undo", "back"),
            role(
                "Rotate right",
                ["right-bumper", "button-a"],
                "rotate turn rotateright",
                "tap"
            ),
            role(
                "Rotate left",
                ["left-bumper", "button-x"],
                "rotateleft",
                "tap"
            ),
            role("Hint, hold piece", "button-y", "hint hold swap"),
        ],
    },
    strategy: {
        label: "Strategy and building",
        signs: [
            "strategy",
            "tactics",
            "build",
            "builder",
            "tower defense",
            "city",
            "rts",
        ],
        roles: [
            role(
                "Select, place",
                "button-a",
                "select place build confirm",
                "select"
            ),
            role("Cancel", "button-b", "cancel back deselect", "back"),
            role("Order, attack-move", "button-x", "order attack command move"),
            role("Open build menu", "button-y", "menu build shop"),
            role("Zoom in", "right-trigger", "zoomin zoom"),
            role("Zoom out", "left-trigger", "zoomout"),
            role("Next unit", "right-bumper", "next cycle"),
            role("Previous unit", "left-bumper", "previous prev"),
        ],
    },
    rhythm: {
        label: "Rhythm and music",
        signs: [
            "rhythm",
            "music",
            "dance",
            "beat",
            "drum",
            "orchestra",
            "conduct",
        ],
        roles: [
            role(
                "Lane 1",
                ["dpad-left", "left-bumper"],
                "lane1 left note1",
                "tap"
            ),
            role(
                "Lane 2",
                ["dpad-down", "left-trigger"],
                "lane2 down note2",
                "tap"
            ),
            role(
                "Lane 3",
                ["button-y", "right-trigger"],
                "lane3 up note3",
                "tap"
            ),
            role(
                "Lane 4",
                ["button-b", "right-bumper"],
                "lane4 right note4",
                "tap"
            ),
            role("Hit the beat", "button-a", "hit beat tap play", "hit"),
        ],
    },
} as const satisfies Record<string, ControlTemplate>;
export type GameKind = keyof typeof CONTROL_TEMPLATES;

const split = (text: string) =>
    text
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);

/** The kind of game its own words point at, or null when they don't. */
export function guessKind(game: {
    kind?: unknown;
    name?: unknown;
    title?: unknown;
    description?: unknown;
    tags?: unknown;
}): GameKind | null {
    if (
        typeof game?.kind === "string" &&
        Object.hasOwn(CONTROL_TEMPLATES, game.kind)
    )
        return game.kind as GameKind;
    const text = ` ${split(
        [game?.name, game?.title, game?.description, game?.tags]
            .flat()
            .filter((part) => typeof part === "string")
            .join(" ")
    ).join(" ")} `;
    let best: GameKind | null = null,
        most = 0;
    for (const [kind, template] of Object.entries(CONTROL_TEMPLATES)) {
        const score = template.signs.filter((sign) =>
            text.includes(` ${sign} `)
        ).length;
        if (score > most) {
            most = score;
            best = kind as GameKind;
        }
    }
    return best;
}

/** Movement and view, the same in every kind of game. */
const MOVES: Array<[RegExp, string[]]> = [
    [/^(turn|look)left$/, ["right-stick-left"]],
    [/^(turn|look)right$/, ["right-stick-right"]],
    [/^(move)?(up|forward|north)$/, ["left-stick-up", "dpad-up"]],
    [
        /^(move)?(down|backward|backwards|south)$/,
        ["left-stick-down", "dpad-down"],
    ],
    [/^(move|steer|strafe)?(left|west)$/, ["left-stick-left", "dpad-left"]],
    [/^(move|steer|strafe)?(right|east)$/, ["left-stick-right", "dpad-right"]],
    [
        /^(move|steer)?x$|^(steer|steering|strafe|turn|horizontal)$/,
        ["left-stick-x"],
    ],
    [/^movey$|^y$|^(vertical)$/, ["left-stick-y"]],
    [/^(look|camera|aim|view)x$|^yaw$/, ["right-stick-x"]],
    [/^(look|camera|aim|view)y$|^pitch$/, ["right-stick-y"]],
];

/** Start belongs to Oncyber (its menu), and is never suggested. */
const SPARE = [
    "button-a",
    "button-x",
    "button-b",
    "button-y",
    "right-bumper",
    "left-bumper",
    "right-trigger",
    "left-trigger",
    "dpad-up",
    "dpad-right",
    "dpad-down",
    "dpad-left",
    "button-select",
    "left-stick-press",
    "right-stick-press",
];

export interface ControlSuggestion {
    action: string;
    gamepad: string[];
    /** Why this button: the role it matched, or null for a spare button. */
    does: string | null;
    haptic?: HapticName;
    /** Milliseconds to stay down, for a button that leaves. */
    hold?: number;
    /** False for a spare button: ask the developer. */
    sure: boolean;
}

/**
 * Pad bindings for the actions that have none. Bindings the game already
 * has are kept and their buttons stay taken.
 */
export function suggestControls(
    input: DeviceInput,
    kind: GameKind | null
): ControlSuggestion[] {
    const template: ControlTemplate = CONTROL_TEMPLATES[kind ?? "explore"];
    const taken = new Set<string>(["button-start"]);
    const open: string[] = [];
    for (const [action, binding] of Object.entries(input ?? {})) {
        const have = gamepadBindings(binding).filter((name) =>
            parseGamepad(name)
        );
        if (have.length) have.forEach((name) => taken.add(name));
        // Start is the page's, and pauses already (controls-sheet.md).
        else if (!actionPauses(action)) open.push(action);
    }
    // The right stick already turns the view: the turn keys need no button.
    if (taken.has("right-stick-x"))
        for (const action of [...open])
            if (/^(turn|look)(left|right)$/.test(split(action).join("")))
                open.splice(open.indexOf(action), 1);
    const found = new Map<string, ControlSuggestion>();
    // Roles first: a car's "forward" is the throttle, not the stick.
    const matches = open
        .flatMap((action) => {
            const words = split(action);
            const joined = words.join("");
            return template.roles.map((r, order) => ({
                action,
                role: r,
                order,
                score: r.words.includes(joined)
                    ? 3
                    : words.some((word) => r.words.includes(word))
                    ? 2
                    : 0,
            }));
        })
        .filter((match) => match.score)
        .sort((a, b) => b.score - a.score || a.order - b.order);
    const moves = (action: string) =>
        MOVES.find(([name]) => name.test(split(action).join("")))?.[1];
    for (const { action, role: r } of matches) {
        if (found.has(action)) continue;
        const pad = r.pad.find((name) => !taken.has(name));
        if (!pad) continue;
        taken.add(pad);
        found.set(action, {
            action,
            gamepad: [pad],
            does: r.does,
            ...(r.haptic ? { haptic: r.haptic } : {}),
            sure: true,
        });
    }
    for (const action of open) {
        if (found.has(action)) continue;
        const pad = moves(action)?.filter((name) => !taken.has(name));
        if (!pad?.length) continue;
        pad.forEach((name) => taken.add(name));
        found.set(action, {
            action,
            gamepad: pad,
            does: "Move or look",
            sure: true,
        });
    }
    for (const action of open) {
        if (found.has(action)) continue;
        const pad = SPARE.find((name) => !taken.has(name));
        if (pad) taken.add(pad);
        found.set(action, {
            action,
            gamepad: pad ? [pad] : [],
            does: null,
            sure: false,
        });
    }
    return open.map((action) => ({
        ...found.get(action)!,
        ...(leavesOnPress(action) && found.get(action)!.gamepad.length
            ? { hold: HOLD_MS }
            : {}),
    }));
}
