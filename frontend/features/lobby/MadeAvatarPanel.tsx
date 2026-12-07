import React, { useId, useRef, useState } from "react";
import styled from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import {
    DEEPEST_SKIN,
    EYE_COLOURS,
    FAIREST_SKIN,
    HAIR_COLOURS,
    MADE_BASES,
    MADE_SLIDERS,
    SUIT_COLOURS,
    madeDefault,
    type MadeBase,
    type MadeFigure,
} from "@features/procedural-avatar/made";
import {
    madeAvatarOf,
    madeAvatarUrl,
    summerKitOf,
    summerKitUrl,
} from "@features/procedural-avatar/catalogue";
import {
    SUMMER_COLOURS,
    SUMMER_LABELS,
    SUMMER_PAINTS,
    SUMMER_SHAPES,
    summerDefault,
    type SummerKit,
    type SummerShape,
} from "@features/procedural-avatar/summerKit";

type Slider = (typeof MADE_SLIDERS)[number];

/** A stepped strip of the colours a slider runs through. */
const swatches = (colours: string[]) => {
    const share = 100 / colours.length;
    return `linear-gradient(to right, ${colours
        .map(
            (colour, i) =>
                `${colour} ${(i * share).toFixed(2)}% ${(
                    (i + 1) *
                    share
                ).toFixed(2)}%`
        )
        .join(", ")})`;
};

function trackOf(key: Slider["key"], made: MadeFigure) {
    switch (key) {
        case "skin": {
            const own =
                MADE_BASES.find((entry) => entry.id === made.base)?.tone ??
                MADE_BASES[0].tone;
            return `linear-gradient(to right, ${FAIREST_SKIN}, ${own}, ${DEEPEST_SKIN})`;
        }
        case "hair":
            return swatches(HAIR_COLOURS.map((entry) => entry.colour));
        case "eyes":
            return swatches(EYE_COLOURS.map((entry) => entry.light));
        case "suit":
            return swatches(SUIT_COLOURS.map((entry) => entry.colour));
        default:
            return undefined;
    }
}

/** What a slider's value reads as beside its label. */
function valueOf(key: Slider["key"], made: MadeFigure) {
    const value = made[key];
    switch (key) {
        case "hair":
            return HAIR_COLOURS[value]?.name;
        case "eyes":
            return EYE_COLOURS[value]?.name;
        case "suit":
            return SUIT_COLOURS[value]?.name;
        default:
            return value === 0
                ? "As drawn"
                : `${value > 0 ? "+" : "−"}${Math.abs(value)}`;
    }
}

type Props = {
    /** The avatar worn now; its sliders are where the panel starts. */
    selectedId?: string;
    /** Wear this address, made with the sliders. */
    onMake: (url: string) => void;
};

/** What a made avatar can start from: the figures, or Summer. */
type Base = MadeBase | "summer";
const BASES: { id: Base; name: string }[] = [
    ...MADE_BASES.map(({ id, name }) => ({ id, name })),
    { id: "summer", name: "Summer" },
];

/** The world behind the picker listens for keys too. */
const keepKeys = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
};

/** -1, 1 or 0: the step an arrow key takes along a row of choices. */
const stepOf = (key: string) =>
    key === "ArrowRight" || key === "ArrowDown"
        ? 1
        : key === "ArrowLeft" || key === "ArrowUp"
        ? -1
        : 0;

/** One slider: a label, what its value reads as, and the range. */
function RangeRow({
    id,
    label,
    reads,
    value,
    min,
    max,
    ends,
    track,
    onChange,
}: {
    id: string;
    label: string;
    reads: string;
    value: number;
    min: number;
    max: number;
    ends: [string, string];
    track?: string;
    onChange: (value: number) => void;
}) {
    return (
        <div className="made-slider">
            <label htmlFor={id}>
                <span>{label}</span>
                <span className="made-value">{reads}</span>
            </label>
            <input
                id={id}
                type="range"
                min={min}
                max={max}
                step={1}
                value={value}
                aria-valuetext={`${reads}, ${ends[0]} to ${ends[1]}`}
                data-coloured={track ? "" : undefined}
                style={
                    {
                        "--track": track,
                        "--at": `${((value - min) / (max - min)) * 100}%`,
                    } as React.CSSProperties
                }
                onKeyDown={keepKeys}
                onChange={(event) => onChange(Number(event.target.value))}
            />
        </div>
    );
}

/** A row of choices, one of them checked: arrow keys move along it. */
function ChoiceRow({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: readonly string[];
    value: number;
    onChange: (value: number) => void;
}) {
    return (
        <div className="made-choice">
            <span className="made-choice-label" aria-hidden="true">
                {label}
            </span>
            <div
                role="radiogroup"
                aria-label={label}
                onKeyDown={(event) => {
                    keepKeys(event);
                    const step = stepOf(event.key);
                    if (!step) return;
                    event.preventDefault();
                    const next =
                        (value + step + options.length) % options.length;
                    onChange(next);
                    (
                        event.currentTarget.children[next] as HTMLElement
                    )?.focus();
                }}
            >
                {options.map((option, i) => (
                    <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={value === i}
                        tabIndex={value === i ? 0 : -1}
                        onClick={() => onChange(i)}
                    >
                        {option}
                    </button>
                ))}
            </div>
        </div>
    );
}

/**
 * The Custom tab of the avatar picker: a figure avatar made with sliders,
 * or an avatar in Summer's style made of its parts and their colours.
 * Each change is worn in the lobby at once, and saved as any choice is
 * once the sliders rest (Lobby.tsx); the address holds the whole avatar
 * (made.ts, summerKit.ts), so everyone sees the same one.
 */
export default function MadeAvatarPanel({ selectedId, onMake }: Props) {
    const [made, setMade] = useState<MadeFigure>(
        () => madeAvatarOf(selectedId) ?? madeDefault()
    );
    const [kit, setKit] = useState<SummerKit>(
        () => summerKitOf(selectedId) ?? summerDefault()
    );
    const [start, setStart] = useState<Base>(() =>
        summerKitOf(selectedId) ? "summer" : made.base
    );
    const ids = useId();
    const worn = useRef(selectedId);
    worn.current = selectedId;
    const make = useRef(onMake);
    make.current = onMake;

    // Worn at once: colours (and a figure's height) change the avatar in
    // place, and any other change swaps it for one built that way.
    const wear = (url: string) => {
        if (url !== worn.current) make.current(url);
    };
    const change = (next: MadeFigure) => {
        setMade(next);
        setStart(next.base);
        wear(madeAvatarUrl(next));
    };
    const changeKit = (next: SummerKit) => {
        setKit(next);
        setStart("summer");
        wear(summerKitUrl(next));
    };
    const chooseBase = (id: Base) => {
        if (id === start) return;
        if (id === "summer") return changeKit(kit);
        if (id === made.base) return change(made);
        // The other character's own colours, with the body kept.
        const own = madeDefault(id);
        const was = madeDefault(made.base);
        change({
            ...made,
            base: id,
            hair: made.hair === was.hair ? own.hair : made.hair,
            eyes: made.eyes === was.eyes ? own.eyes : made.eyes,
        });
    };

    return (
        <Panel aria-label="Make your avatar">
            <div
                className="made-bases"
                role="radiogroup"
                aria-label="Start from"
                onKeyDown={(event) => {
                    keepKeys(event);
                    const step = stepOf(event.key);
                    if (!step) return;
                    event.preventDefault();
                    const at = BASES.findIndex((entry) => entry.id === start);
                    const next =
                        BASES[(at + step + BASES.length) % BASES.length];
                    chooseBase(next.id);
                    (
                        event.currentTarget.querySelector(
                            `[data-base="${next.id}"]`
                        ) as HTMLElement
                    )?.focus();
                }}
            >
                <span className="made-label">Start from</span>
                {BASES.map((entry) => (
                    <button
                        key={entry.id}
                        type="button"
                        role="radio"
                        data-base={entry.id}
                        aria-checked={start === entry.id}
                        tabIndex={start === entry.id ? 0 : -1}
                        onClick={() => chooseBase(entry.id)}
                    >
                        {entry.name}
                    </button>
                ))}
                <button
                    type="button"
                    className="made-reset"
                    onClick={() =>
                        start === "summer"
                            ? changeKit(summerDefault())
                            : change(madeDefault(made.base))
                    }
                >
                    Reset
                </button>
            </div>
            {start === "summer" ? (
                <>
                    <div className="made-choices">
                        {(Object.keys(SUMMER_SHAPES) as SummerShape[]).map(
                            (key) => (
                                <ChoiceRow
                                    key={key}
                                    label={SUMMER_LABELS[key]}
                                    options={SUMMER_SHAPES[key]}
                                    value={kit[key]}
                                    onChange={(value) =>
                                        changeKit({ ...kit, [key]: value })
                                    }
                                />
                            )
                        )}
                    </div>
                    <div className="made-sliders made-paints">
                        {SUMMER_PAINTS.map((key) => (
                            <RangeRow
                                key={key}
                                id={`${ids}summer-${key}`}
                                label={SUMMER_LABELS[key]}
                                reads={SUMMER_COLOURS[kit[key]].name}
                                value={kit[key]}
                                min={0}
                                max={SUMMER_COLOURS.length - 1}
                                ends={[
                                    SUMMER_COLOURS[0].name,
                                    SUMMER_COLOURS[SUMMER_COLOURS.length - 1]
                                        .name,
                                ]}
                                track={swatches(
                                    SUMMER_COLOURS.map((entry) => entry.colour)
                                )}
                                onChange={(value) =>
                                    changeKit({ ...kit, [key]: value })
                                }
                            />
                        ))}
                    </div>
                </>
            ) : (
                <div className="made-sliders">
                    {MADE_SLIDERS.map((slider) => (
                        <RangeRow
                            key={slider.key}
                            id={`${ids}${slider.key}`}
                            label={slider.label}
                            reads={valueOf(slider.key, made)}
                            value={made[slider.key]}
                            min={slider.min}
                            max={slider.max}
                            ends={slider.ends}
                            track={trackOf(slider.key, made)}
                            onChange={(value) =>
                                change({ ...made, [slider.key]: value })
                            }
                        />
                    ))}
                </div>
            )}
        </Panel>
    );
}

const Panel = styled.div`
    box-sizing: border-box;
    min-height: var(--strip-height, 210px);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 24px 16px;
    pointer-events: auto;
    text-shadow: ${lobby.glass.textShadow};
    .made-bases {
        display: flex;
        align-items: center;
        gap: 4px;
    }
    .made-label {
        margin-right: 6px;
        color: ${lobby.color.secondary};
        font-size: 12px;
    }
    .made-bases button {
        height: 28px;
        padding: 0 12px;
        border: 1px solid ${base.color.line.faint};
        border-radius: 999px;
        background: transparent;
        color: ${lobby.color.secondary};
        font-size: 12px;
        line-height: 20px;
        transition: border-color ${base.motion.fast}ms ease,
            color ${base.motion.fast}ms ease;
    }
    .made-bases button:hover {
        color: ${lobby.color.ink};
    }
    .made-bases [aria-checked="true"] {
        border-color: #ffffff99;
        color: ${lobby.color.ink};
    }
    .made-bases .made-reset {
        margin-left: auto;
        border-color: transparent;
    }
    .made-choices {
        display: grid;
        /* The left column as wide as its chips, so the six shades fit on
           one line beside them. */
        grid-template-columns: auto minmax(0, 1fr);
        gap: 8px 28px;
    }
    .made-choice-label {
        display: block;
        font-size: 12px;
        line-height: 18px;
    }
    .made-choice [role="radiogroup"] {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 2px;
    }
    .made-choice button {
        height: 24px;
        padding: 0 9px;
        border: 1px solid ${base.color.line.faint};
        border-radius: 999px;
        background: transparent;
        color: ${lobby.color.secondary};
        font-size: 11px;
        line-height: 18px;
        transition: border-color ${base.motion.fast}ms ease,
            color ${base.motion.fast}ms ease;
    }
    .made-choice button:hover {
        color: ${lobby.color.ink};
    }
    .made-choice [aria-checked="true"] {
        border-color: #ffffff99;
        color: ${lobby.color.ink};
    }
    .made-choice button:focus-visible,
    .made-bases button:focus-visible {
        outline: 2px solid var(--oc-accent, #2567ff);
        outline-offset: 2px;
    }
    .made-sliders {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px 28px;
    }
    .made-paints {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px 20px;
    }
    @media (max-width: 560px) {
        .made-sliders,
        .made-choices {
            grid-template-columns: minmax(0, 1fr);
        }
    }
    .made-slider label {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        line-height: 18px;
    }
    .made-value {
        color: ${lobby.color.secondary};
        font-family: var(--oc-mono, "SFMono-Regular", monospace);
        font-size: 11px;
        letter-spacing: -0.02em;
    }
    input[type="range"] {
        --rail: 4px;
        display: block;
        width: 100%;
        height: 20px;
        margin: 2px 0 0;
        background: transparent;
        appearance: none;
        -webkit-appearance: none;
        cursor: pointer;
    }
    input[type="range"]:focus-visible {
        outline: 2px solid var(--oc-accent, #2567ff);
        outline-offset: 2px;
        border-radius: 6px;
    }
    /* The rail: the colours it runs through, or a plain line filled to
       the value. */
    input[type="range"]::-webkit-slider-runnable-track {
        height: var(--rail);
        border-radius: 999px;
        background: linear-gradient(
                to right,
                ${lobby.color.ink} var(--at),
                ${base.color.line.faint} var(--at)
            )
            center / 100% 100%;
    }
    input[type="range"]::-moz-range-track {
        height: var(--rail);
        border-radius: 999px;
        background: linear-gradient(
            to right,
            ${lobby.color.ink} var(--at),
            ${base.color.line.faint} var(--at)
        );
    }
    input[type="range"][data-coloured] {
        --rail: 8px;
    }
    input[type="range"][data-coloured]::-webkit-slider-runnable-track {
        background: var(--track);
        box-shadow: inset 0 0 0 1px #ffffff26;
    }
    input[type="range"][data-coloured]::-moz-range-track {
        background: var(--track);
        box-shadow: inset 0 0 0 1px #ffffff26;
    }
    input[type="range"]::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 16px;
        height: 16px;
        margin-top: calc((var(--rail) - 16px) / 2);
        border: 2px solid #15171c;
        border-radius: 50%;
        background: ${lobby.color.ink};
        box-shadow: 0 1px 4px #0006;
    }
    input[type="range"]::-moz-range-thumb {
        width: 12px;
        height: 12px;
        border: 2px solid #15171c;
        border-radius: 50%;
        background: ${lobby.color.ink};
        box-shadow: 0 1px 4px #0006;
    }
`;
