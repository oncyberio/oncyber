import type { CSSProperties } from "react";
import styled, { css } from "styled-components";
import { actionTokens as action, baseTokens as base } from "@styles/tokens";
import { cents, drinks } from "./display";
import { CAP, CAP_STEP, MIN_CAP, isValidCap } from "./terms";

const title = "Auto-pay in Luna Luna";
const unitsPerCent = 10_000;

// The same switch controls a proposed limit at checkout and an existing
// permission in the wallet. Only the former can change its amount.
export function AutoPaySwitch({
    checked,
    disabled,
    onChange,
    managing = false,
}: {
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
    managing?: boolean;
}) {
    return (
        <Switch
            data-on={checked || undefined}
            data-locked={disabled || undefined}
        >
            <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
                <g
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="M3.5 17A12.5 12.5 0 0 1 26 8.5M26 3.5v5h-5" />
                    <path d="M28.5 15A12.5 12.5 0 0 1 6 23.5M6 28.5v-5h5" />
                </g>
                <path
                    fill="currentColor"
                    d="M17.5 7.8c.5-.6 1.4-.2 1.2.6l-1.4 5.8H21c.7 0 1 .7.6 1.2l-7.1 8.8c-.5.6-1.4.2-1.2-.6l1.4-5.8H11c-.7 0-1-.7-.6-1.2z"
                />
            </svg>
            <span>
                {title}
                {!managing && (
                    <small id="refill-hint">Skip confirmation on refills</small>
                )}
            </span>
            <input
                type="checkbox"
                role="switch"
                aria-label={title}
                aria-describedby={managing ? "budget-left" : "refill-hint"}
                aria-controls={managing ? undefined : "lemonade-cap"}
                checked={checked}
                disabled={disabled}
                onChange={(event) => onChange(event.currentTarget.checked)}
            />
        </Switch>
    );
}

export function AutoPay({
    enabled,
    disabled,
    cap,
    remembered,
    onToggle,
    onCap,
}: {
    enabled: boolean;
    disabled: boolean;
    cap: bigint;
    remembered: boolean;
    onToggle: (enabled: boolean) => void;
    onCap: (cap: bigint) => void;
}) {
    const fill = Number(cap - MIN_CAP) / Number(CAP - MIN_CAP);
    return (
        <div>
            <AutoPaySwitch
                checked={enabled}
                disabled={disabled}
                onChange={onToggle}
            />
            <Reveal
                id="lemonade-cap"
                aria-hidden={!enabled}
                onTransitionEnd={(event) => {
                    if (enabled && event.propertyName === "grid-template-rows")
                        event.currentTarget.scrollIntoView?.({
                            block: "nearest",
                        });
                }}
            >
                <div>
                    <div className="cap-readout">
                        <span>
                            <strong>{cents(cap)}</strong> limit
                        </span>
                        <span>
                            <svg
                                width="12"
                                height="18"
                                viewBox="0 0 12 18"
                                aria-hidden="true"
                            >
                                <path
                                    d="M4.5 1h3m-3 2v2c0 2-2 2-2 4v6.5a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V9c0-2-2-2-2-4V3M3 9h6M3 14h6"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinecap="round"
                                />
                            </svg>
                            {drinks(cap)}
                        </span>
                    </div>
                    <Rail
                        dir="ltr"
                        style={{ "--fill": fill * 100 + "%" } as CSSProperties}
                    >
                        <input
                            type="range"
                            min={Number(MIN_CAP) / unitsPerCent}
                            max={Number(CAP) / unitsPerCent}
                            step={Number(CAP_STEP) / unitsPerCent}
                            value={Number(cap) / unitsPerCent}
                            aria-label="Auto-pay spending limit"
                            aria-valuetext={
                                cents(cap) +
                                " total, covers " +
                                drinks(cap) +
                                " with fees"
                            }
                            aria-describedby="limit-terms"
                            disabled={disabled || !enabled}
                            onChange={(event) => {
                                const units = BigInt(
                                    event.currentTarget.valueAsNumber *
                                        unitsPerCent
                                );
                                if (isValidCap(units)) onCap(units);
                            }}
                        />
                        <div aria-hidden="true">
                            <span>{cents(MIN_CAP)}</span>
                            <span>{cents(CAP)}</span>
                        </div>
                    </Rail>
                    <small id="limit-terms">
                        Includes this drink and fees.{" "}
                        {remembered
                            ? "Valid for 7 days on this browser."
                            : "Ends in 15 minutes or when you leave."}
                    </small>
                </div>
            </Reveal>
        </div>
    );
}

const Switch = styled.label`
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: ${base.radius.control}px;
    width: 100%;
    min-height: 48px;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    > svg {
        color: ${base.color.selectionEnd};
    }
    g {
        transform-origin: center;
    }
    > span {
        font-size: 15px;
        line-height: 1.3;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.015em;
    }
    && small {
        display: block;
        margin-top: 3px;
        letter-spacing: normal;
        font-weight: ${base.font.weight.regular};
    }
    input {
        appearance: none;
        margin: 0;
        width: 44px;
        height: 26px;
        padding: 3px;
        border: 0;
        border-radius: ${action.radius.pill}px;
        background: ${base.color.line.strong};
        cursor: inherit;
        color: var(--oc-ink);
    }
    input::before {
        content: "";
        display: block;
        width: 20px;
        height: 20px;
        background: currentColor;
        border-radius: 50%;
    }
    &[data-locked] {
        cursor: default;
    }
    &:hover input:enabled:not(:checked) {
        background: ${base.color.line.hover};
    }
    &[data-on] input {
        background: ${base.color.selectionEnd};
    }
    &[data-on] input::before {
        background: var(--oc-panel);
        transform: translateX(18px);
    }
    &[data-on] g {
        transform: rotate(180deg);
    }
    @media (prefers-reduced-motion: no-preference) {
        input,
        input::before {
            transition: transform var(--oc-standard) var(--oc-ease),
                background-color var(--oc-fast);
        }
        g {
            transition: transform calc(2 * var(--oc-enter)) var(--oc-ease);
        }
        svg {
            transition: transform var(--oc-standard) var(--oc-ease);
        }
        &:hover:not([data-locked]) svg {
            transform: rotate(-12deg);
        }
    }
    @media (forced-colors: active) {
        input {
            appearance: auto;
        }
        input::before {
            display: none;
        }
    }
`;

const Reveal = styled.div`
    display: grid;
    grid-template-rows: 1fr;
    scroll-margin-block-end: var(--gap);
    > div {
        overflow: hidden;
        min-height: 0;
    }
    &[aria-hidden="true"] {
        visibility: hidden;
        grid-template-rows: 0fr;
        opacity: 0;
        transform: translateY(-6px);
    }
    .cap-readout,
    .cap-readout span {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: ${base.font.size.md}px;
        color: var(--oc-secondary);
    }
    .cap-readout {
        justify-content: space-between;
        padding-top: 18px;
    }
    .cap-readout span:first-child {
        align-items: baseline;
    }
    strong {
        color: var(--oc-ink);
        font-size: 26px;
        line-height: 1;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.04em;
    }
    .cap-readout svg {
        transform: rotate(12deg);
    }
    && small {
        display: block;
        margin-top: 12px;
        line-height: 1.4;
    }
    @media (prefers-reduced-motion: no-preference) {
        transition: grid-template-rows var(--oc-enter) var(--oc-ease),
            opacity var(--oc-standard), transform var(--oc-enter) var(--oc-ease),
            visibility var(--oc-enter);
    }
`;

const thumb = css`
    appearance: none;
    width: 20px;
    height: 20px;
    border: none;
    border-radius: 50%;
    background: var(--oc-ink);
    box-shadow: 0 0 0 3px var(--oc-panel);
    @media (prefers-reduced-motion: no-preference) {
        transition: transform var(--oc-fast) var(--oc-ease);
    }
`;
const Rail = styled.div`
    position: relative;
    input {
        display: block;
        appearance: none;
        width: 100%;
        margin: 0;
        height: 44px;
        padding: 0;
        border: 0;
        background: transparent;
        cursor: ew-resize;
        touch-action: pan-y;
        color: var(--oc-ink);
        position: relative;
    }
    &::before {
        content: "";
        position: absolute;
        top: 20px;
        left: 10px;
        right: 10px;
        height: 4px;
        border-radius: ${action.radius.pill}px;
        background: linear-gradient(
                    90deg,
                    ${base.color.selectionStart},
                    ${base.color.selectionEnd}
                )
                left center / var(--fill) 100% no-repeat,
            ${base.color.line.strong};
    }
    input::-webkit-slider-thumb {
        ${thumb}
    }
    input::-moz-range-thumb {
        ${thumb}
    }
    @media (forced-colors: none) {
        && input:focus-visible {
            outline: none;
        }
        input:focus-visible::-webkit-slider-thumb {
            box-shadow: 0 0 0 2px var(--oc-panel),
                0 0 0 4px ${base.color.selectionEnd};
        }
        input:focus-visible::-moz-range-thumb {
            box-shadow: 0 0 0 2px var(--oc-panel),
                0 0 0 4px ${base.color.selectionEnd};
        }
    }
    input:enabled:active::-webkit-slider-thumb {
        transform: scale(1.12);
    }
    input:enabled:active::-moz-range-thumb {
        transform: scale(1.12);
    }
    > div {
        display: flex;
        justify-content: space-between;
        font-size: ${base.font.size.sm}px;
        color: var(--oc-muted);
        margin-top: -4px;
    }
    @media (forced-colors: active) {
        input {
            appearance: auto;
        }
        &::before {
            display: none;
        }
    }
`;
