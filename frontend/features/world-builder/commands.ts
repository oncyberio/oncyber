import { paint, kinds, type Kind, type Plan, themes, times } from "./plan";

export const names: Record<Kind, string> = {
    wheel: "Ferris wheel",
    carousel: "Carousel",
    booth: "Booth",
    tree: "Tree",
    lamp: "Lamp",
    fountain: "Fountain",
    arch: "Arch",
    cottage: "Cottage",
    garden: "Flower bed",
    pond: "Pond",
};

const aliases: Record<string, Kind> = {
    "ferris wheel": "wheel",
    "flower bed": "garden",
    house: "cottage",
    light: "lamp",
    stall: "booth",
    gate: "arch",
    "merry-go-round": "carousel",
};
const colors: Record<string, string> = {
    red: paint[0],
    teal: paint[1],
    gold: paint[2],
    orange: paint[2],
    blue: paint[3],
    pink: paint[4],
    purple: paint[5],
};
const singular = (word: string) =>
    word === "arches" ? "arch" : word.replace(/s$/, "");
function object(word: string) {
    const single = singular(word);
    return kinds.find((k) => k === single) ?? aliases[single];
}
const amounts = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
];

/** Cheap, exact edits work for guests too. Only accept a whole command.
 * Never silently discard constraints that should go to the model. */
export function quickEdits(
    plan: Plan,
    request: string,
    selection?: string
): unknown[] | null {
    const text = request.trim().replace(/[.!]$/, "").toLowerCase();
    const target = plan.items.find((item) => item.id === selection);
    if (target) {
        const paintOne = text.match(
            /^(?:paint|make) (?:it|this|this one|the selected object) ([a-z]+)$/
        );
        if (paintOne && Object.hasOwn(colors, paintOne[1]))
            return [
                { op: "change", id: target.id, color: colors[paintOne[1]] },
            ];
        if (
            /^(?:remove|delete) (?:it|this|this one|the selected object)$/.test(
                text
            )
        )
            return [{ op: "remove", id: target.id }];
    }
    const rename = request
        .trim()
        .match(/^(?:rename(?: (?:it|the world))?(?: to)?|call it) (.+)$/i);
    if (rename) return [{ op: "set", title: rename[1] }];
    const repaint = text.match(
        /^(?:paint|make) (?:all |the )?([a-z ]+?) ([a-z]+)(?: and ([a-z]+))?$/
    );
    if (
        repaint &&
        kinds.includes(object(repaint[1])) &&
        Object.hasOwn(colors, repaint[2]) &&
        (!repaint[3] || Object.hasOwn(colors, repaint[3]))
    ) {
        const kind = object(repaint[1]);
        if (!text.includes(" all ") && singular(repaint[1]) === repaint[1]) {
            if (target?.kind === kind && !repaint[3])
                return [
                    { op: "change", id: target.id, color: colors[repaint[2]] },
                ];
            if (plan.items.filter((i) => i.kind === kind).length > 1)
                return null;
        }
        return [
            {
                op: "paint",
                kind,
                colors: repaint
                    .slice(2)
                    .filter(Boolean)
                    .map((c) => colors[c]),
            },
        ];
    }
    const avenue = text.match(/^line the (?:path|entrance) with (.+)$/);
    if (avenue && kinds.includes(object(avenue[1])))
        return [
            {
                op: "arrange",
                pattern: "avenue",
                kind: object(avenue[1]),
                count: 8,
            },
        ];
    const edits: unknown[] = [];
    let grid = plan.theme === "empty";
    for (const phrase of text.split(/\s*(?:,|\band\b)\s*/)) {
        const time = times.find((t) =>
            new RegExp(
                "^(?:(?:make it|switch to|set time to|set|turn it to) )?" +
                    t +
                    "(?:time)?$"
            ).test(phrase)
        );
        if (time) {
            edits.push({ op: "set", time });
            continue;
        }
        const theme = themes.find((t) =>
            new RegExp(
                "^(?:start|build|create|make)(?: with)? (?:an? )?" +
                    (t === "empty" ? "empty(?: space| grid| world)?" : t) +
                    "$"
            ).test(phrase)
        );
        if (theme && !edits.length) {
            grid = theme === "empty";
            edits.push({ op: "start", theme });
            continue;
        }
        const part = phrase.match(
            /^(add|place|plant|remove) (?:(a|an|the|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) )?([a-z -]+?)(?: (?:on the|to the|at the) (left|right|back|front))?$/
        );
        if (!part) return null;
        const [, verb, amount, word, side] = part;
        const kind = object(word);
        if (!kinds.includes(kind)) return null;
        const count = amounts.includes(amount)
            ? amounts.indexOf(amount)
            : /^\d+$/.test(amount)
            ? Number(amount)
            : 1;
        if (verb === "remove") {
            if (side || edits.length || !count) return null;
            const matches = plan.items.filter((i) => i.kind === kind);
            if (!matches.length || count > matches.length) return null;
            if (
                count === 1 &&
                target?.kind === kind &&
                singular(word) === word
            ) {
                edits.push({ op: "remove", id: target.id });
                continue;
            }
            if (amount === "the" && matches.length > 1) return null;
            edits.push(
                ...matches
                    .slice(-count)
                    .map((i) => ({ op: "remove", id: i.id }))
            );
        } else {
            edits.push({
                op: "add",
                kind,
                count,
                ...(side === "left"
                    ? { x: grid ? -4 : -12 }
                    : side === "right"
                    ? { x: grid ? 4 : 12 }
                    : side === "back"
                    ? { z: grid ? -4 : -18 }
                    : side === "front"
                    ? { z: grid ? 4 : 16 }
                    : {}),
            });
        }
    }
    return edits;
}
