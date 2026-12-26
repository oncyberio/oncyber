import React, { useId, useRef, useState } from "react";
import styled, { css, keyframes } from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";

const models = [
    {
        id: "ps5",
        label: "PS5",
        title: "Hold Create + PS",
        action: "Start with the controller off. Hold both buttons until the light bar flashes.",
        pair: "When the blue light flashes, select DualSense Wireless Controller.",
    },
    {
        id: "xbox",
        label: "Xbox",
        title: "Press Xbox, then hold Pair",
        action: "Turn on the controller. Hold Pair on the top edge for three seconds.",
        pair: "When the Xbox button flashes quickly, select Xbox Wireless Controller.",
    },
    {
        id: "pro",
        label: "Switch Pro",
        title: "Hold SYNC",
        action: "Hold the button next to USB-C until the four green lights start moving.",
        pair: "While the green lights move, select Pro Controller.",
    },
    {
        id: "joy",
        label: "Joy-Con",
        title: "Hold SYNC",
        action: "Detach the Joy-Cons. Hold the small round button on one inner rail until the lights move.",
        pair: "Select Joy-Con (L) or Joy-Con (R) while its lights move. Repeat for the other side.",
    },
] as const;
type Model = (typeof models)[number]["id"];

// The same viewBox as the key mapping illustrations, with room for callouts.
// Both the art and the targets scale together, even on a short display.
function Label({
    x,
    y,
    width,
    children,
}: {
    x: number;
    y: number;
    width: number;
    children: string;
}) {
    return (
        <g className="label" transform={`translate(${x} ${y})`}>
            <rect x={-width / 2} y={-8} width={width} height={16} rx={8} />
            <text y={3.3} textAnchor="middle">
                {children}
            </text>
        </g>
    );
}

// Light the face of the bottom key, keeping its original symbol legible.
function FaceKey({ model, right }: { model: Model; right: string }) {
    if (model === "ps5")
        return (
            <g transform="translate(53 43.9)">
                <circle r="5.9" />
                <path
                    className="cross"
                    d="M-2.3-2.3L2.3 2.3M2.3-2.3L-2.3 2.3"
                />
            </g>
        );
    const joy = model === "joy";
    return (
        <>
            {joy && (
                <g transform="translate(-33 68.8)">
                    <circle r="4.5" />
                    <path className="arrow" d="M0 2L1.9-1.3H-1.9Z" />
                </g>
            )}
            <g
                fill={right}
                transform={joy ? "translate(33 39.8)" : "translate(47 41.8)"}
            >
                <circle r={joy ? 4.5 : 5.9} />
                <text textAnchor="middle" dy=".36em" fontSize={joy ? 5 : 6.4}>
                    {model === "xbox" ? "A" : "B"}
                </text>
            </g>
        </>
    );
}

// These lights illustrate what to look for. Only the host can confirm a pad.
function Lights({ model }: { model: Model }) {
    if (model === "ps5")
        return (
            <g className="led blue">
                {[-1, 1].map((side) => (
                    <g key={side} transform={`scale(${side} 1)`}>
                        <path d="M28.4 2.6L25.6 26C25.1 30 22.8 32 19 32V33.4H26.8L30.6 2.6Z" />
                        <path
                            className="filament"
                            d="M29.3 3L26.4 26Q25.6 32.7 19.2 32.7"
                        />
                    </g>
                ))}
            </g>
        );
    if (model === "xbox")
        return (
            <circle
                className="led power"
                cy="12.6"
                r="5.4"
                fill="currentColor"
            />
        );
    return (
        <g className="players">
            {[0, 1, 2, 3].map((index) => (
                <g
                    key={index}
                    className="led"
                    style={{ animationDelay: `${index * base.motion.fast}ms` }}
                >
                    {model === "pro" ? (
                        <rect
                            x={-10.5 + index * 6}
                            y="73.5"
                            width="3"
                            height="1.8"
                            rx=".65"
                        />
                    ) : (
                        <circle cx="-13.6" cy={47 + index * 4} r="1.2" />
                    )}
                </g>
            ))}
        </g>
    );
}
// Keep a white center for contrast. Only the edge picks up the accent.
function KeyLight({ id, tint }: { id: string; tint: string }) {
    return (
        <radialGradient id={id} cy=".43" r=".6">
            <stop stopColor={base.color.white} />
            <stop
                offset=".5"
                stopColor={`color-mix(in srgb, ${tint} 16%, white)`}
            />
            <stop
                offset=".9"
                stopColor={`color-mix(in srgb, ${tint} 62%, white)`}
                stopOpacity=".88"
            />
            <stop offset="1" stopColor={tint} stopOpacity=".62" />
        </radialGradient>
    );
}
function Diagram({ model, step }: { model: Model; step: number }) {
    const id = "pad-key-" + useId().replace(/:/g, "");
    const surface = `url(#${id})`;
    const right = model === "joy" ? `url(#${id}-right)` : surface;
    const tint =
        model === "ps5" || model === "joy"
            ? base.color.anaglyphBlue
            : lobby.color.micOn;
    return (
        <svg
            className="diagram"
            aria-hidden="true"
            viewBox="-122 -48 244 166"
            fill="none"
        >
            <defs>
                <KeyLight id={id} tint={tint} />
                {model === "joy" && (
                    <KeyLight
                        id={id + "-right"}
                        tint={base.color.accentCreate}
                    />
                )}
            </defs>
            <image
                href={`/icons/pairing/${model}.svg`}
                x="-122"
                y="-48"
                width="244"
                height="166"
            />
            {step === 0 && (
                <g className="callouts">
                    {model === "ps5" && (
                        <>
                            <path d="M-34.5 7V-29Q-34.5-37-42-37H-77 M0 60V91" />
                            <g className="lit" fill={surface}>
                                <rect
                                    x="-35.7"
                                    y="8.9"
                                    width="3.4"
                                    height="7.4"
                                    rx="1.7"
                                    transform="rotate(-7 -34 12.6)"
                                />
                                <circle cy="54" r="4" />
                            </g>
                            <Label x={-92} y={-37} width={43}>
                                Create
                            </Label>
                            <Label x={0} y={98} width={26}>
                                PS
                            </Label>
                        </>
                    )}
                    {model === "xbox" && (
                        <>
                            <path d="M-13-7V-29Q-13-37-21-37H-83 M8 12.6H12Q18 12.6 18 6V-29Q18-37 26-37H83" />
                            <g className="lit" fill={surface}>
                                <circle cx="-13" cy="-2.8" r="2.2" />
                                <circle cy="12.6" r="5.4" />
                            </g>
                            <Label x={-91} y={-37} width={32}>
                                Pair
                            </Label>
                            <Label x={91} y={-37} width={37}>
                                Xbox
                            </Label>
                        </>
                    )}
                    {model === "pro" && (
                        <>
                            <path d="M13-7V-29Q13-37 21-37H82" />
                            <circle
                                className="lit"
                                fill={surface}
                                cx="13"
                                cy="-2.8"
                                r="2.2"
                            />
                            <Label x={91} y={-37} width={40}>
                                SYNC
                            </Label>
                        </>
                    )}
                    {model === "joy" && (
                        <>
                            <path d="M-9.6 40H9.6 M0 40V-26" />
                            <g className="lit" fill={surface}>
                                <circle cx="-13.6" cy="40" r="2" />
                                <circle fill={right} cx="13.6" cy="40" r="2" />
                            </g>
                            <Label x={0} y={-32} width={40}>
                                SYNC
                            </Label>
                        </>
                    )}
                </g>
            )}
            {step === 1 && <Lights model={model} />}
            {step === 2 && (
                <g className="face" fill={surface}>
                    <FaceKey model={model} right={right} />
                </g>
            )}
        </svg>
    );
}

/**
 * The host owns connection detection. Pairing itself happens in OS settings.
 * `stacked` keeps the picture above its steps in a short window, for a
 * sidebar that has no room beside it.
 */
export default function ControllerGuide({
    stacked = false,
}: {
    stacked?: boolean;
}) {
    const { t } = useCyberTranslation();
    const [choice, select] = useState(0);
    const [step, setStep] = useState(0);
    const model = models[choice];
    const previous = useRef<HTMLButtonElement>(null);
    const nextStep = useRef<HTMLButtonElement>(null);
    const choose = (index: number) => {
        if (index === choice) return;
        select(index);
        setStep(0);
    };
    return (
        <Guide data-controller-guide="" $stacked={stacked}>
            <div role="group" aria-label={t("Controller type")}>
                {models.map((item, index) => (
                    <button
                        key={item.id}
                        type="button"
                        data-primary={choice === index || undefined}
                        aria-pressed={choice === index}
                        onClick={() => choose(index)}
                        onKeyDown={(event) => {
                            if (
                                event.key !== "ArrowLeft" &&
                                event.key !== "ArrowRight"
                            )
                                return;
                            event.preventDefault();
                            event.stopPropagation();
                            const next =
                                (index +
                                    (event.key === "ArrowRight" ? 1 : -1) +
                                    models.length) %
                                models.length;
                            choose(next);
                            event.currentTarget.parentElement
                                .querySelectorAll("button")
                                [next].focus();
                        }}
                    >
                        {item.label}
                    </button>
                ))}
            </div>
            <Diagram key={model.id} model={model.id} step={step} />
            <div className="instructions" aria-live="polite" aria-atomic="true">
                <div
                    className="progress"
                    aria-label={t("Step {step} of 3", { step: step + 1 })}
                    role="img"
                >
                    {[0, 1, 2].map((n) => (
                        <i key={n} data-current={step === n || undefined} />
                    ))}
                </div>
                <div key={step} className="instruction">
                    <strong>
                        {t(
                            [
                                model.title,
                                "Open Bluetooth settings",
                                "Press any button",
                            ][step]
                        )}
                    </strong>
                    <span>
                        {t(
                            [
                                model.action,
                                model.pair,
                                model.id === "joy"
                                    ? "Press a button on a paired Joy-Con with this tab active."
                                    : "Keep this tab active and press a button. For USB, use a data cable.",
                            ][step]
                        )}
                    </span>
                </div>
            </div>
            <div className="advance">
                {step > 0 && (
                    <button
                        type="button"
                        ref={previous}
                        aria-label={t("Previous step")}
                        onClick={() => {
                            if (step === 1) nextStep.current?.focus();
                            setStep(step - 1);
                        }}
                    >
                        <Icon name="back" size={18} />
                    </button>
                )}
                {step < 2 ? (
                    <button
                        type="button"
                        ref={nextStep}
                        className="next"
                        onClick={() => {
                            if (step === 1) previous.current?.focus();
                            setStep(step + 1);
                        }}
                    >
                        {t(step === 0 ? "Next" : "I’ve paired it")}
                    </button>
                ) : (
                    <span role="status" className="waiting">
                        <i aria-hidden="true" />
                        {t("Waiting for controller")}
                    </span>
                )}
            </div>
        </Guide>
    );
}

const pulse = keyframes`
    0%, 100% { fill-opacity: 1; }
    55% { fill-opacity: .62; }
`;
const blink = keyframes`
    0%, 46%, 100% { opacity: 1; }
    68%, 82% { opacity: .14; }
`;
const chase = keyframes`
    0%,20% { opacity:1; }
    48%,100% { opacity:.15; }
`;
const reveal = keyframes`
    from { opacity: 0; transform: translateY(4px) scale(.98); }
`;
const beside = css`
    @media (min-width: 640px) and (max-height: 500px) {
        display: grid;
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
        grid-template-rows: auto 1fr auto;
        column-gap: 12px;
        [role="group"] {
            grid-column: 1/-1;
        }
        .diagram {
            grid-area: 2/1/4;
            max-height: 126px;
        }
        .instructions {
            align-self: center;
            margin-top: 6px;
        }
        .advance {
            align-self: end;
        }
    }
`;
const Guide = styled.div<{ $stacked: boolean }>`
    min-width: 0;
    color: ${base.color.paper};
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.4
        ${base.font.sans};
    letter-spacing: -0.01em;
    [role="group"] {
        display: grid;
        grid-template-columns: 1fr 1.1fr 1.6fr 1.3fr;
        padding: 3px;
        border-radius: ${base.radius.control}px;
        background: ${base.color.line.subtle};
    }
    && button {
        font: inherit;
        font-size: ${base.font.size.md}px;
        letter-spacing: inherit;
        color: ${base.color.secondary};
        min-height: 34px;
        padding: 0 2px;
        border-radius: ${base.radius.inset}px;
        border: 0;
        background: none;
        cursor: pointer;
        transition: color ${base.motion.fast}ms,
            background ${base.motion.fast}ms;
        &:hover {
            color: ${base.color.paper};
            background: ${base.color.line.soft};
        }
        &[aria-pressed="true"] {
            color: ${base.color.paperInk};
            background: ${base.color.paper};
            font-weight: ${base.font.weight.medium};
        }
        &:focus-visible {
            outline: ${base.focus.width}px solid ${base.color.white};
            outline-offset: ${base.focus.offset}px;
        }
        @media (pointer: coarse) {
            min-height: 44px;
        }
    }
    .diagram {
        display: block;
        width: 100%;
        max-height: clamp(132px, 23dvh, 216px);
        margin: 10px auto 6px;
        fill: none;
        overflow: visible;
    }
    image {
        filter: drop-shadow(
            0 6px 5px color-mix(in srgb, ${base.color.black} 48%, transparent)
        );
    }
    .callouts path {
        stroke: currentColor;
        stroke-width: 0.72;
        stroke-linecap: round;
        opacity: 0.72;
    }
    .label rect {
        fill: currentColor;
    }
    .callouts text {
        fill: ${base.color.paperInk};
        font: ${base.font.weight.medium} 10px ${base.font.sans};
    }
    .face text,
    .arrow {
        fill: ${base.color.paperInk};
        font-family: Arial, sans-serif;
        font-weight: 600;
    }
    .cross {
        fill: none;
        stroke: ${base.color.paperInk};
        stroke-linecap: round;
        stroke-width: 1.1;
    }
    .blue {
        fill: ${base.color.anaglyphBlue};
    }
    .filament {
        fill: none;
        stroke: currentColor;
        stroke-width: 0.5;
        stroke-opacity: 0.7;
    }
    .players {
        fill: ${lobby.color.micOn};
    }
    .instructions {
        text-align: center;
        padding: 0 6px;
    }
    .progress {
        display: flex;
        justify-content: center;
        gap: 5px;
        margin: 2px 0 12px;
    }
    .progress i {
        height: 4px;
        width: 4px;
        border-radius: 4px;
        background: ${base.color.line.strong};
    }
    .progress i[data-current] {
        background: currentColor;
        width: 16px;
    }
    .instruction strong {
        display: block;
        font-size: 16px;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.025em;
    }
    .instruction span {
        display: block;
        min-height: 2.8em;
        margin-top: 4px;
        color: ${base.color.secondary};
        text-wrap: balance;
    }
    .advance {
        display: flex;
        gap: 8px;
        margin-top: 14px;
    }
    && .advance button,
    && .waiting {
        display: flex;
        justify-content: center;
        align-items: center;
        flex: 0 0 44px;
        min-height: 44px;
        border-radius: var(--guide-action-radius, ${base.radius.control}px);
        padding: 0;
        background: ${base.color.line.soft};
        font-size: ${base.font.size.body}px;
    }
    && .advance .next,
    && .waiting {
        flex: 1;
        font-weight: ${base.font.weight.medium};
        background: ${base.color.paper};
        color: ${base.color.paperInk};
    }
    && .advance button:hover {
        filter: brightness(0.92);
    }
    && .advance button:active {
        transform: scale(0.985);
    }
    && .waiting {
        background: ${base.color.line.faint};
        color: ${base.color.secondary};
        gap: 10px;
    }
    .waiting i {
        border-radius: 50%;
        width: 7px;
        height: 7px;
        background: currentColor;
    }
    @media (max-height: 600px) {
        font-size: ${base.font.size.md}px;
        .diagram {
            margin: 6px auto 2px;
        }
        .progress {
            margin-bottom: 6px;
        }
        .advance {
            margin-top: 8px;
        }
    }
    ${({ $stacked }) => !$stacked && beside}
    @media (prefers-reduced-motion: no-preference) {
        .diagram,
        .instruction {
            animation: ${reveal} ${base.motion.enter}ms ${base.motion.ease};
        }
        .lit,
        .face circle {
            animation: ${pulse} ${base.motion.enter * 8}ms ease-in-out infinite;
        }
        .power,
        .blue,
        .waiting i {
            animation: ${blink} ${base.motion.enter * 4}ms ease-in-out infinite;
        }
        .players .led {
            animation: ${chase} ${base.motion.fast * 7}ms linear infinite;
        }
        .progress i {
            transition: width ${base.motion.standard}ms ${base.motion.ease};
        }
    }
`;
