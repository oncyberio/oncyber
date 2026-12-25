import React, { useRef, useState } from "react";
import styled, { keyframes } from "styled-components";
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
        action: "Hold the small button beside the USB-C port until the player lights start moving.",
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
function Target({ x, y, r = 6 }: { x: number; y: number; r?: number }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <circle className="signal" r={r} />
            <circle className="target" r={r} />
        </g>
    );
}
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
        <g transform={`translate(${x} ${y})`}>
            <rect x={-width / 2} y={-8} width={width} height={16} rx={8} />
            <text y={3.3} textAnchor="middle">
                {children}
            </text>
        </g>
    );
}

// These lights illustrate what to look for. Only the host can confirm a pad.
function Lights({ model }: { model: Model }) {
    if (model === "ps5")
        return (
            <g className="led blue">
                <path d="M-29.8 3L-27 26Q-26 33-19 33 M29.8 3L27 26Q26 33 19 33" />
            </g>
        );
    if (model === "xbox")
        return <circle className="led power" cy="12.6" r="5.8" />;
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
                            x={-10 + index * 6}
                            y="75"
                            width="3"
                            height="3"
                            rx="1"
                        />
                    ) : (
                        <circle cx="-13.6" cy={47 + index * 4} r="1.55" />
                    )}
                </g>
            ))}
        </g>
    );
}
function Diagram({ model, step }: { model: Model; step: number }) {
    return (
        <svg
            className="diagram"
            aria-hidden="true"
            viewBox="-122 -48 244 166"
            fill="none"
        >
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
                            <path d="M-34 6V-29Q-34-37-42-37H-77 M0 61V91" />
                            <Target x={-34} y={12.6} r={6.6} />
                            <Target x={0} y={54} r={7} />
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
                            <path d="M-13-9V-29Q-13-37-21-37H-83 M8 12.6H12Q18 12.6 18 6V-29Q18-37 26-37H83" />
                            <Target x={-13} y={-2.8} />
                            <Target x={0} y={12.6} r={8} />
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
                            <path d="M13-9V-29Q13-37 21-37H82" />
                            <Target x={13} y={-2.8} />
                            <Label x={91} y={-37} width={40}>
                                SYNC
                            </Label>
                        </>
                    )}
                    {model === "joy" && (
                        <>
                            <path d="M-7.6 40H7.6 M0 40V-26" />
                            <Target x={-13.6} y={40} />
                            <Target x={13.6} y={40} />
                            <Label x={0} y={-32} width={40}>
                                SYNC
                            </Label>
                        </>
                    )}
                </g>
            )}
            {step === 1 && <Lights model={model} />}
            {step === 2 && (
                <Target
                    x={model === "ps5" ? 53 : model === "joy" ? 33 : 47}
                    y={model === "ps5" ? 44 : model === "joy" ? 39.8 : 41.8}
                    r={9}
                />
            )}
        </svg>
    );
}

/** The host owns connection detection. Pairing itself happens in OS settings. */
export default function ControllerGuide() {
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
        <Guide data-controller-guide="">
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
                        {t(step === 0 ? "OK" : "I’ve paired it")}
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
    0% { transform: scale(1); opacity: .85; }
    82%,100% { transform: scale(2); opacity: 0; }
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
const Guide = styled.div`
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
    .callouts path,
    .target,
    .signal {
        stroke: currentColor;
        stroke-width: 1;
    }
    .callouts path {
        opacity: 0.85;
    }
    .callouts rect {
        fill: currentColor;
    }
    svg text {
        fill: ${base.color.paperInk};
        font: ${base.font.weight.medium} 10px ${base.font.sans};
    }
    .target {
        stroke-width: 1.3;
        filter: drop-shadow(0 0 3px ${base.color.line.selected});
    }
    .signal {
        opacity: 0;
        transform-origin: center;
        transform-box: fill-box;
    }
    .led {
        fill: currentColor;
        filter: drop-shadow(0 0 4px currentColor)
            drop-shadow(0 0 1px currentColor);
    }
    .blue {
        color: ${base.color.anaglyphBlue};
        fill: none;
        stroke: currentColor;
        stroke-width: 2.5;
        stroke-linecap: round;
    }
    .players {
        color: ${lobby.color.micOn};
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
        border-radius: ${base.radius.control}px;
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
    @media (min-width: 640px) and (max-height: 500px) {
        display: grid;
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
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
    @media (prefers-reduced-motion: no-preference) {
        .diagram,
        .instruction {
            animation: ${reveal} ${base.motion.enter}ms ${base.motion.ease};
        }
        .signal {
            animation: ${pulse} ${base.motion.enter * 8}ms ease-out infinite;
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
