export type TemplateShelf = "Templates" | "Hangouts";
export type Shelf = "Games" | "Galleries" | TemplateShelf;
export function isTemplateShelf(shelf: Shelf): shelf is TemplateShelf {
    return shelf === "Templates" || shelf === "Hangouts";
}
export function templateTitle(shelf: Shelf) {
    if (shelf === "Templates") return "Gallery templates";
    if (shelf === "Hangouts") return "Hangout templates";
}
export type View =
    | "home"
    | "create"
    | "game"
    | "cloud"
    | "brief"
    | "grid"
    | "saved";
export type Navigation = {
    view: View;
    shelf: Shelf;
    /** The shelf to return to after creating. */
    previous: Exclude<Shelf, TemplateShelf>;
};
export type Destination = Shelf | Exclude<View, "home"> | "back";

export function navigate(state: Navigation, target: Destination): Navigation {
    switch (target) {
        case "Games":
        case "Galleries":
            return { view: "home", shelf: target, previous: target };
        case "Hangouts":
        case "Templates":
            return { ...state, view: "home", shelf: target };
        case "create":
        case "cloud":
        case "brief":
        case "game":
            return { ...state, view: target, shelf: state.previous };
        case "back":
            if (state.view === "grid" || state.view === "saved")
                return { ...state, view: "home" };
            if (state.view === "brief" || state.view === "cloud")
                return navigate(state, "game");
            if (state.view === "game" || isTemplateShelf(state.shelf))
                return navigate(state, "create");
            if (state.view === "create") return navigate(state, state.previous);
            return state;
        default:
            return { ...state, view: target };
    }
}

export const wrap = (index: number, length: number) =>
    length ? (index + length) % length : 0;

/** What each button does, as the key that does the same (shortcuts.ts). */
const bindings = [
    "Enter",
    "Escape",
    "i",
    "/",
    "q",
    "e",
    "",
    "",
    "p",
    "Menu",
    "t",
    "v",
];
export interface PadState {
    held: boolean[];
    direction: string;
    repeatAt: number;
}

/** Face buttons fire on an edge. Only directions repeat while held. */
export function samplePad(
    pad: Pick<Gamepad, "buttons" | "axes">,
    now: number,
    previous?: PadState
) {
    const held = pad.buttons.map((button) => button.pressed);
    const [x, y] = pad.axes;
    const direction =
        held[14] || x < -0.6
            ? "ArrowLeft"
            : held[15] || x > 0.6
            ? "ArrowRight"
            : held[12] || y < -0.6
            ? "ArrowUp"
            : held[13] || y > 0.6
            ? "ArrowDown"
            : "";
    const changed = direction !== previous?.direction;
    const repeat = changed || now >= previous.repeatAt;
    const key =
        bindings.find((key, i) => key && held[i] && !previous?.held[i]) ||
        (repeat ? direction : "");
    return {
        key,
        held,
        direction,
        repeatAt: repeat ? now + (changed ? 420 : 180) : previous.repeatAt,
    };
}
