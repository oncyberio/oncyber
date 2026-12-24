import { buttonLabel, type PadFamily } from "./pad.ts";

/**
 * The controller in the player's hands, drawn from the front in one colour:
 * the text colour around it, in several strengths. Every button is a
 * `[data-pad-button]` group with a `.back` to light up. Measured in
 * millimetres, from the middle of the top edge, as the real ones are.
 * Used by padRemap.ts.
 */

/** Both sides from the right one. */
const mirrored = (body: string) =>
    `${body}<g transform="scale(-1 1)">${body}</g>`;

interface Shape {
    /** The grip and top on the right, and on the left mirrored. */
    side: string;
    /** What the sides are set into. */
    core: string;
    /** Bumper and trigger on the right. */
    bumper: string;
    trigger: string;
    /** Where the names on those two stand. */
    names: [bumper: [number, number], trigger: [number, number]];
    leftStick: [number, number];
    rightStick: [number, number];
    dpad: [number, number];
    face: [number, number];
    /** How far a face button is from the middle of the four, and its size. */
    spread: number;
    button: number;
}

const PLAYSTATION: Shape = {
    side: "M30.6 2.6C40 .6 54 .4 61.5 3.2C69.5 6.2 73.2 14 75.4 24.5C79.6 42 84.4 64 84.6 84C84.7 97.6 78.6 106.6 70 106.4C61.6 106.2 57 99.4 53 90.4C49.2 81.8 45.6 75.8 41.4 71.6C44.4 62 43.4 50.4 36.4 43.4C32.6 39.6 28.4 38.6 26.8 33.4Z",
    core: "M-26.8 33.4H26.8C28.4 38.6 32.6 39.6 36.4 43.4C43.4 50.4 44.4 62 41.4 71.6C38.8 74.4 35 75.6 30 75.6H-30C-35 75.6-38.8 74.4-41.4 71.6C-44.4 62-43.4 50.4-36.4 43.4C-32.6 39.6-28.4 38.6-26.8 33.4Z",
    bumper: "M36.8-1.4C36.6-6.6 38.6-9.4 43-9.6H55.4C63-9.4 68.4-5 71.2 4.4C68.6 1.4 65.6.2 62.4-.8C55-2.8 45.6-2.4 36.8-1.4Z",
    trigger:
        "M40.2-12.4C40-21 43-27.4 49-27.6H54.6C62-27.4 66.6-19.6 68.2-7.4C64.8-10.6 60.6-12.4 55.6-12.5Z",
    names: [
        [53, -5.9],
        [53.6, -19.4],
    ],
    leftStick: [-26.4, 57],
    rightStick: [26.4, 57],
    dpad: [-53, 31.5],
    face: [53, 31.5],
    spread: 12.4,
    button: 5.9,
};
const XBOX: Shape = {
    side: "M0 5.4C10 5.4 15.6 4.4 19.6 2C26 .2 48 0 56.6 3.8C64.6 7.2 69 14 71.6 24C76 41 80.4 62 80 80C79.6 94 73.6 102.6 65.6 102.4C57.8 102.2 52.6 95.4 46.6 87C41 79.2 37 76.6 28.6 76.4H0Z",
    core: "M-19.6 2C-15.6 4.4-10 5.4 0 5.4S15.6 4.4 19.6 2C21 9 17.4 20.6 0 20.6S-21 9-19.6 2Z",
    bumper: "M22.6-1.6C23-6.4 25.6-8.8 30-9H50.6C59.6-8.6 65.4-3.4 68.4 6C65.4 2.8 61.4.4 57-.8C47.6-3.2 34-3 22.6-1.6Z",
    trigger:
        "M35.6-12C35.6-20.6 39.4-27 45.6-27.2H51C58.6-27 63.4-18.8 65.2-6.6C61.6-10 57-11.8 51-12Z",
    names: [
        [44.4, -5.9],
        [50, -19],
    ],
    leftStick: [-47, 30],
    rightStick: [24.4, 55.4],
    dpad: [-24.4, 55.4],
    face: [47, 30],
    spread: 11.8,
    button: 5.9,
};

const at = ([x, y]: [number, number]) => `transform="translate(${x} ${y})"`;
const group = (name: string, body: string, place = "") =>
    `<g data-pad-button="${name}" ${place}>${body}</g>`;
const escapeText = (text: string) =>
    text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const word = (text: string, x: number, y: number, size: number) =>
    `<text x="${x}" y="${y}" dy=".36em" font-size="${size}">${escapeText(
        text
    )}</text>`;

/** The four shapes, as they are printed on the buttons. */
const SHAPES: Record<string, string> = {
    "button-a": '<path d="M-2.3-2.3L2.3 2.3M2.3-2.3L-2.3 2.3"/>',
    "button-b": '<circle r="2.7"/>',
    "button-x": '<rect x="-2.3" y="-2.3" width="4.6" height="4.6" rx=".2"/>',
    "button-y": '<path d="M0-2.9L2.8 2H-2.8Z"/>',
};
const FACE: Array<[name: string, x: number, y: number]> = [
    ["button-y", 0, -1],
    ["button-x", -1, 0],
    ["button-b", 1, 0],
    ["button-a", 0, 1],
];
const TURN = { up: 0, right: 90, down: 180, left: 270 };

export function padPicture(family: PadFamily): string {
    const sony = family === "playstation";
    const shape = sony ? PLAYSTATION : XBOX;
    const name = (button: string) =>
        buttonLabel(button, family, { exact: true });

    const shoulders = (["bumper", "trigger"] as const)
        .map((part, i) =>
            (["left", "right"] as const)
                .map((side) => {
                    const [x, y] = shape.names[i],
                        sign = side === "left" ? -1 : 1;
                    return group(
                        `${side}-${part}`,
                        `<path class="back" ${
                            sign < 0 ? 'transform="scale(-1 1)"' : ""
                        } d="${shape[part]}"/>${word(
                            name(`${side}-${part}`),
                            x * sign,
                            y,
                            5.2
                        )}`
                    );
                })
                .join("")
        )
        .join("");

    const face = FACE.map(([button, x, y]) =>
        group(
            button,
            `<circle class="back" r="${shape.button}"/>${
                sony ? SHAPES[button] : word(name(button), 0, 0, 6.4)
            }`,
            at([
                shape.face[0] + x * shape.spread,
                shape.face[1] + y * shape.spread,
            ])
        )
    ).join("");

    // Four keys on one, one cross on the other.
    const arm = sony
        ? "M-2.7-15.4H2.7C3.9-15.4 4.7-14.6 4.7-13.4V-8.2L0-3.2L-4.7-8.2V-13.4C-4.7-14.6-3.9-15.4-2.7-15.4Z"
        : "M-2.2-12.4H2.2C3.2-12.4 3.9-11.7 3.9-10.7V-3.9L0 0L-3.9-3.9V-10.7C-3.9-11.7-3.2-12.4-2.2-12.4Z";
    const dpad = Object.entries(TURN)
        .map(([way, turn]) =>
            group(
                `dpad-${way}`,
                `<path class="back" d="${arm}"/><path class="mark" d="M0-${
                    sony ? 13.2 : 10.6
                }L1.7-${sony ? 10.8 : 8.2}H-1.7Z"/>`,
                `transform="translate(${shape.dpad.join(" ")}) rotate(${turn})"`
            )
        )
        .join("");

    const stick = (button: string, place: [number, number]) =>
        `<g ${at(place)}><circle class="well" r="14"/></g>${group(
            button,
            `<circle class="back" r="11"/><circle class="rim" r="7.8"/>${word(
                sony ? name(button) : button[0].toUpperCase(),
                0,
                0,
                5
            )}`,
            at(place)
        )}`;

    const small = (button: string, place: [number, number], turn = 0) =>
        group(
            button,
            sony
                ? '<rect class="back" x="-1.7" y="-3.7" width="3.4" height="7.4" rx="1.7"/>'
                : `<circle class="back" r="3.5"/>${
                      button === "button-start"
                          ? '<path class="fine" d="M-1.5-1.2H1.5M-1.5 0H1.5M-1.5 1.2H1.5"/>'
                          : '<path class="fine" d="M-1.6-1.6H.6V.6H-1.6ZM-.6 .6V1.6H1.6V-.6H.6"/>'
                  }`,
            `transform="translate(${place.join(" ")}) rotate(${turn})"`
        );

    const middle = sony
        ? `<path class="plate" d="M-28.4 2.6C-10 1.4 10 1.4 28.4 2.6L25.6 26C25.1 30 22.8 32 19 32H-19C-22.8 32-25.1 30-25.6 26Z"/>
<circle class="dot" cy="54" r="4"/><rect class="dot" x="-4" y="62.4" width="8" height="2.4" rx="1.2"/>
${small("button-select", [-34, 12.6], -7)}${small(
              "button-start",
              [34, 12.6],
              7
          )}`
        : `<circle class="dot" cy="12.6" r="5.4"/><rect class="dot" x="-2.6" y="38" width="5.2" height="3" rx="1.5"/>
${small("button-select", [-12, 30])}${small("button-start", [12, 30])}`;

    return `<svg viewBox="-88 -30 176 139" aria-hidden="true">
<defs><linearGradient id="oncyber-pad-skin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".2"/><stop offset=".55" stop-color="currentColor" stop-opacity=".12"/><stop offset="1" stop-color="currentColor" stop-opacity=".06"/></linearGradient></defs>
${shoulders}
${
    sony
        ? `<path class="core" d="${shape.core}"/>${mirrored(
              `<path class="skin" d="${shape.side}"/>`
          )}`
        : `<path class="fill" d="${shape.side}${leftOf(
              shape.side
          )}"/>${mirrored(
              `<path class="edge" d="${shape.side.replace("Z", "")}"/>`
          )}<path class="core" d="${shape.core}"/>`
}
${middle}
${sony ? "" : `<circle class="well" ${at(shape.dpad)} r="14"/>`}
${stick("left-stick-press", shape.leftStick)}${stick(
        "right-stick-press",
        shape.rightStick
    )}${dpad}${face}</svg>`;
}

/** The same outline on the other side of the middle. Absolute paths only. */
function leftOf(path: string): string {
    return path.replace(/([A-Z])([^A-Z]*)/g, (_, command, rest) => {
        const numbers = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
        return (
            command +
            numbers
                .map((n: number, i: number) =>
                    command === "V" || i % 2 ? n : -n
                )
                .join(" ")
        );
    });
}
