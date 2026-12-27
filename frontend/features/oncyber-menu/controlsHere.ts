import { keyText, type ShortcutDevice } from "@features/controller/Shortcut";
import type { GameButtons } from "@features/controller/controllerStore";
import type {
    ControlGroup,
    ControlRow,
} from "../../../games/runtime/src/controls";
import { buttonLabel } from "../../../games/runtime/src/pad";
import { padButtonNow } from "../../../games/runtime/src/padLayout";
import { keyLabel } from "../../../games/runtime/src/uiControls";
import type { MenuPlace } from "./menuPlace";

/**
 * The Controls page's lists: what does what in this place, then what does
 * the same everywhere on Oncyber. A game says its own as it starts
 * (games/runtime/src/controls.ts). Nothing here draws or reads the page.
 */

const row = (
    label: string,
    keys: string[],
    buttons: string[],
    touch?: ControlRow["touch"]
): ControlRow => ({ label, actions: [], keys, buttons, touch });

/** The lobby and every space are walked the same way. */
const WALKING = [
    row(
        "Walk",
        [
            "KeyW",
            "KeyA",
            "KeyS",
            "KeyD",
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
        ],
        ["left-stick"],
        "stick"
    ),
    row("Look around", ["Mouse"], ["right-stick"], "drag"),
    row("Run", ["ShiftLeft"], ["right-trigger", "left-stick-press"]),
    row("Jump", ["Space"], ["button-a"]),
];
/** Home's shelf. */
const CHOOSING = [
    row("Choose", ["ArrowLeft", "ArrowRight"], ["left-stick", "dpad"]),
    row("Open", ["Enter"], ["button-a"]),
];

export interface ControlsKnown {
    /** What the game on the page said, if it is one that does. */
    game: ControlGroup[] | null;
    /** Its buttons, and where the visitor put them. */
    buttons: GameButtons | null;
    /** The walking buttons. */
    world: GameButtons;
}

/** Each button where the visitor has put it. */
const moved = (
    groups: ControlGroup[],
    layout: GameButtons["layout"] | undefined
) =>
    groups.map((group) => ({
        ...group,
        rows: group.rows.map((one) => ({
            ...one,
            buttons: one.buttons.map((name) =>
                padButtonNow(name, group.id, layout ?? {})
            ),
        })),
    }));

/** An older game says only its buttons: better those than nothing. */
const fromButtons = ({ map }: GameButtons): ControlGroup[] =>
    map.groups.map(({ id, label, rows }) => ({
        id,
        label,
        rows: rows.map(({ button, label, hold }) => ({
            ...row(label, [], [button]),
            hold,
        })),
    }));

export function controlsHere(
    place: MenuPlace | null,
    { game, buttons, world }: ControlsKnown
): ControlGroup[] {
    const has = (id: string) =>
        place?.tools?.some((one) => one.id === id && !one.concealed);
    const own: ControlGroup[] =
        game || buttons
            ? moved(game ?? fromButtons(buttons), buttons?.layout)
            : place?.game
            ? []
            : place?.home
            ? [{ id: "home", label: "", rows: CHOOSING }]
            : place
            ? moved(
                  [
                      {
                          id: "",
                          label: "",
                          rows: [
                              ...WALKING,
                              ...(has("emotes")
                                  ? [
                                        row(
                                            "Emotes",
                                            place.emoteKeys
                                                ? [place.emoteKeys]
                                                : [],
                                            ["button-y"]
                                        ),
                                    ]
                                  : []),
                              ...(has("search")
                                  ? [
                                        row(
                                            "Search worlds",
                                            [],
                                            ["button-select"]
                                        ),
                                    ]
                                  : []),
                          ],
                      },
                  ],
                  world.layout
              )
            : [];
    const page = [
        row("Menu", place?.keyboard ? ["KeyO"] : [], ["button-start"]),
        ...(has("chat") ? [row("Write in the chat", ["Enter"], [])] : []),
        ...(has("voice")
            ? [row("Microphone", place?.game ? [] : ["Control+KeyM"], [])]
            : []),
        ...(place?.sound ? [row("Sound", ["KeyM"], [])] : []),
    ];
    return [...own, { id: "everywhere", label: "Everywhere", rows: page }];
}

const has = (keys: readonly string[], ...all: string[]) =>
    all.every((one) => keys.includes(one));
const WASD = ["KeyW", "KeyA", "KeyS", "KeyD"];
const ARROWS = ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"];
/** More caps than this are a puzzle, not a hint. */
const MOST_CAPS = 3;

/** What is printed on the caps: the four walking keys are one. */
export function capsOf(keys: readonly string[]): string[] {
    const caps: string[] = [];
    let rest = [...keys];
    for (const [set, name] of [
        [WASD, "W A S D"],
        [ARROWS, "↑ ← ↓ →"],
    ] as const)
        if (has(rest, ...set)) {
            caps.push(name);
            rest = rest.filter((one) => !set.includes(one));
        }
    for (const key of rest) {
        const cap = key.includes("+")
            ? keyText(key.replace(/\bKey/, ""))
            : keyLabel(key);
        if (!caps.includes(cap)) caps.push(cap);
    }
    return caps.slice(0, MOST_CAPS);
}

/** "With {finesse}: curled", with what does it on this device in its place. */
export function noteText(
    note: string,
    rows: readonly ControlRow[],
    device: ShortcutDevice
): string {
    return note.replace(/\{([\w-]+)\}/g, (whole, action) => {
        const found = rows.find(({ actions }) => actions.includes(action));
        if (!found) return whole;
        if (!device || device === "keyboard")
            return capsOf(found.keys)[0] ?? found.label;
        return found.buttons[0]
            ? buttonLabel(found.buttons[0], device, { exact: true })
            : found.label;
    });
}
