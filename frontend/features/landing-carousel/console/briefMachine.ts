import { quickEdits } from "@features/world-builder/commands";
import {
    applyEdits,
    paint,
    starter,
    type Plan,
} from "@features/world-builder/plan";

export const questions = [
    "What kind of game do you want to build?",
    "Where does it take place?",
    "Who’s playing?",
    "How do you want to play?",
    "What’s it called?",
] as const;
export const choices = [
    ["Race", "Hide and seek", "Treasure hunt"],
    ["Empty world", "Carnival", "Village", "Garden"],
    ["Solo", "With friends", "Shared world"],
    ["Desktop", "Mobile", "Controller"],
    ["Skip"],
];
export const lastQuestion = questions.length - 1;

type Phase = "off" | "dark" | "walking" | "settled" | "asking" | "done";
type Revision = { request: string; plan: Plan };
export type GameBrief = {
    phase: Phase;
    answers: string[];
    plan?: Plan;
    editing?: boolean;
    edits: Revision[];
    error?: string;
};
export const initialBrief: GameBrief = { phase: "off", answers: [], edits: [] };

type Event =
    | { type: "start"; reduced: boolean }
    | { type: "tick"; elapsed: number }
    | { type: "answer"; value: string }
    | { type: "edit"; request: string; command: string }
    | { type: "previous" | "continue" | "review" | "undo" | "exit" };

// The animation and both avatar rigs sample the same time since entry.
const dark = 300,
    start = 460,
    stop = start + 1500;
export const readyAt = stop + 720;
function ease(ms: number, from: number, to: number) {
    const t = Math.min(1, Math.max(0, (ms - from) / (to - from)));
    return t * t * (3 - 2 * t);
}

function stride(t: number) {
    const ramp = 0.15;
    if (t < ramp) return (t * t) / (2 * ramp * (1 - ramp));
    if (t > 1 - ramp) return 1 - stride(1 - t);
    return (t - ramp / 2) / (1 - ramp);
}

export function motion(ms: number) {
    const travel = Math.min(1, Math.max(0, (ms - start) / (stop - start)));
    return {
        shade: ease(ms, 0, dark),
        glass: ease(ms, dark, start + 170),
        walk:
            ease(ms, start - 50, start + 170) *
            (1 - ease(ms, stop - 190, stop)),
        turn:
            ease(ms, dark, start + 160) * (1 - ease(ms, stop - 240, stop + 50)),
        // Ease into the first step and out of the last, steady in between.
        travel: stride(travel),
        seconds: travel * 1.55,
        zoom: ease(ms, stop - 210, readyAt),
    };
}

export function phaseAt(ms: number) {
    if (ms < dark) return "dark";
    if (ms < stop) return "walking";
    return ms < readyAt ? "settled" : "asking";
}

export function title(state: GameBrief) {
    if (!state.plan) return;
    const named =
        state.answers[4] ||
        state.edits.some(({ plan }) => plan.title !== state.plan.title);
    return named ? state.plan.title : undefined;
}

function scene([kind, place]: string[]) {
    // A genre or a custom setting is a description, not permission to
    // populate the world. Only a named template supplies scenery.
    const theme = /^(village|pueblo)$/i.test(place)
        ? "village"
        : /^(garden|jardín)$/i.test(place)
        ? "garden"
        : /^(carnival|feria|carnaval)$/i.test(place)
        ? "carnival"
        : "empty";
    if (theme === "empty") return starter("empty");
    const time = theme === "village" ? "night" : "sunset";
    const gameColor = paint[Math.max(0, choices[0].indexOf(kind))];
    const plan = starter(theme);
    plan.time = time;
    for (const item of plan.items) {
        if (item.kind === "arch") item.color = gameColor;
    }
    return plan;
}

export function transition(state: GameBrief, event: Event): GameBrief {
    const { phase, answers, edits } = state;
    switch (event.type) {
        case "start":
            return phase === "off"
                ? {
                      ...initialBrief,
                      plan: scene([]),
                      phase: event.reduced ? "asking" : "dark",
                  }
                : state;
        case "tick": {
            if (phase === "off" || phase === "asking" || phase === "done")
                return state;
            const next = phaseAt(event.elapsed);
            return phase === next ? state : { ...state, phase: next };
        }
        case "answer": {
            if (phase !== "asking") return state;
            const value = event.value.trim();
            const name = answers.length === lastQuestion;
            if (!value && !name) return state;
            if (name && (value.length > 48 || /[<>]/.test(value)))
                return {
                    ...state,
                    error: "Use up to 48 characters without angle brackets.",
                };
            const next = [...answers, value];
            const plan = next.length === 2 ? scene(next) : state.plan;
            return {
                ...state,
                phase: name ? "done" : "asking",
                answers: next,
                plan: name && value ? { ...plan, title: value } : plan,
                error: undefined,
            };
        }
        case "previous": {
            if (!answers.length || edits.length || state.editing) return state;
            const previous = answers.slice(0, -1);
            return {
                ...initialBrief,
                phase: "asking",
                answers: previous,
                plan: scene(previous),
            };
        }
        case "continue":
            return phase === "done" && !state.editing
                ? { ...state, editing: true }
                : state;
        case "review":
            return state.editing
                ? { ...state, editing: false, error: undefined }
                : state;
        case "edit": {
            if (!state.editing) return state;
            const commands = quickEdits(state.plan, event.command);
            if (!commands)
                return {
                    ...state,
                    error: "Try a scene command like “Add a tree” or “Make it night”.",
                };
            try {
                const plan = applyEdits(state.plan, commands);
                return {
                    ...state,
                    plan,
                    edits: [
                        ...edits,
                        { request: event.request, plan: state.plan },
                    ],
                    error: undefined,
                };
            } catch {
                return {
                    ...state,
                    error: "That change doesn’t fit. Try a smaller edit.",
                };
            }
        }
        case "undo": {
            if (!state.editing || !edits.length) return state;
            return {
                ...state,
                plan: edits.at(-1).plan,
                edits: edits.slice(0, -1),
                error: undefined,
            };
        }
        case "exit":
            return initialBrief;
    }
}

// Translate the small command vocabulary, leaving names and unknown requests
// intact. quickEdits still has to recognize the complete command.
export function spanishCommand(request: string) {
    const rename = request.match(/^(?:llámalo|cambia el nombre a) (.+)$/i);
    if (rename) return "rename " + rename[1];
    const words: Record<string, string> = {
        "haz que sea de noche": "make it night",
        "haz que atardezca": "make it sunset",
        "pon farolas en el camino": "line the path with lamps",
        "de día": "day",
        "de noche": "night",
        "al atardecer": "sunset",
        noche: "night",
        día: "day",
        atardecer: "sunset",
    };
    const text = request.toLowerCase().replace(/[.!]$/, "");
    if (Object.hasOwn(words, text)) return words[text];
    const commands: Record<string, string> = {
        añade: "add",
        agrega: "add",
        quita: "remove",
        elimina: "remove",
        pinta: "paint",
        un: "a",
        una: "a",
        dos: "two",
        tres: "three",
        cuatro: "four",
        árbol: "tree",
        árboles: "trees",
        farola: "lamp",
        farolas: "lamps",
        casa: "cottage",
        casas: "cottages",
        estanque: "pond",
        estanques: "ponds",
        arco: "arch",
        arcos: "arches",
        fuente: "fountain",
        fuentes: "fountains",
        noria: "wheel",
        carrusel: "carousel",
        puesto: "booth",
        puestos: "booths",
        azul: "blue",
        rojo: "red",
        roja: "red",
        azules: "blue",
        rojas: "red",
        rojos: "red",
        rosa: "pink",
        morada: "purple",
        morado: "purple",
        los: "the",
        las: "the",
        la: "the",
        el: "the",
        de: "",
        y: "and",
    };
    return text
        .split(/\s+/)
        .map((word) => (Object.hasOwn(commands, word) ? commands[word] : word))
        .filter(Boolean)
        .join(" ");
}
