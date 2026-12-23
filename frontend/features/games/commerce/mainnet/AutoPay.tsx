import { useId, type CSSProperties } from "react";
import styled, { css } from "styled-components";
import { actionTokens as action, baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { budgetText, drinks } from "./display";
import {
    CAP,
    CAP_STEP,
    MAX_CAP,
    MIN_CAP,
    decimalAmount,
    isValidCap,
} from "./terms";

// A linear $15 slider would put every old choice in the first pixel.
// Keep half-cent steps through 10¢, then use 5¢, 25¢ and 50¢ stops.
const stops: bigint[] = [MIN_CAP];
for (const [end, step] of [
    [CAP, CAP_STEP],
    [1_000_000n, 50_000n],
    [5_000_000n, 250_000n],
    [MAX_CAP, 500_000n],
]) {
    for (let n = stops[stops.length - 1] + step; n <= end; n += step)
        stops.push(n);
}
const marks = [MIN_CAP, 250_000n, 1_000_000n, 5_000_000n, MAX_CAP];

function readLimit(value: string) {
    const match = /^(\d{0,2})(?:[.,](\d{1,3}))?$/.exec(value);
    if (!match) return;
    const units =
        BigInt(match[1] || "0") * 1_000_000n +
        BigInt((match[2] || "").padEnd(6, "0"));
    if (isValidCap(units)) return units;
}

// The same switch controls a proposed limit at checkout and an existing
// permission in the wallet. Only the former can change its amount.
export function AutoPaySwitch({
    checked,
    disabled,
    onChange,
    managing = false,
    birdwatch = false,
}: {
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
    managing?: boolean;
    birdwatch?: boolean;
}) {
    const title = birdwatch ? "Spending limit" : "Auto-pay in Luna Luna";
    const mask = "orbit-" + useId().replace(/:/g, "");
    const ring = "M27.5 16C35.5 16 27.2 21.5 16.3 24.35S-4 26.6 5.7 21.1";
    return (
        <Switch
            data-on={checked || undefined}
            data-locked={disabled || undefined}
        >
            <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
                <defs>
                    <mask id={mask}>
                        <rect width="32" height="32" fill="white" />
                        <path
                            d={ring}
                            stroke="black"
                            strokeWidth="4.5"
                            fill="none"
                        />
                    </mask>
                </defs>
                <path
                    fill="currentColor"
                    mask={"url(#" + mask + ")"}
                    d="M20 1.8c.75-.86 2.1-.1 1.72.95L18.1 12h6.05c1 0 1.48 1.15.82 1.9L10.3 30.3c-.7.8-2.02.13-1.68-.9L13 18.1H7.35c-1.02 0-1.5-1.18-.85-1.94Z"
                />
                <path
                    d={ring}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.85"
                    strokeLinecap="round"
                />
            </svg>
            <span>
                {title}
                {!managing && !birdwatch && (
                    <small id="refill-hint">Skip confirmation on refills</small>
                )}
            </span>
            <input
                type="checkbox"
                role="switch"
                aria-label={title}
                aria-describedby={
                    managing
                        ? "budget-left"
                        : birdwatch
                        ? undefined
                        : "refill-hint"
                }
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
    draft,
    onDraft,
    review,
    topUp,
    birdwatch = false,
}: {
    enabled: boolean;
    disabled: boolean;
    cap: bigint;
    remembered: boolean;
    onToggle: (enabled: boolean) => void;
    onCap: (cap: bigint) => void;
    draft?: string;
    onDraft: (draft?: string) => void;
    review: boolean;
    topUp?: () => void;
    birdwatch?: boolean;
}) {
    const editing = draft !== undefined;
    const parsed = editing ? readLimit(draft) : undefined;
    // Insert a typed amount at its exact value so neither the label nor
    // the next keyboard step silently rounds it to a nearby preset.
    const scale = stops.includes(cap)
        ? stops
        : [...stops, cap].sort((a, b) => Number(a - b));
    const position = scale.indexOf(cap);
    const last = scale.length - 1;
    const fill = position / last;
    return (
        <div className={birdwatch ? "bird-limit" : undefined}>
            <AutoPaySwitch
                birdwatch={birdwatch}
                checked={enabled}
                disabled={disabled}
                onChange={onToggle}
            />
            <Reveal
                id="lemonade-cap"
                aria-hidden={!enabled}
                onTransitionEnd={(event) => {
                    if (
                        !birdwatch &&
                        enabled &&
                        event.propertyName === "grid-template-rows"
                    )
                        event.currentTarget.scrollIntoView?.({
                            block: "nearest",
                        });
                }}
            >
                <div>
                    {editing ? (
                        <div className="cap-editor">
                            <span>$</span>
                            <input
                                autoFocus
                                autoComplete="off"
                                inputMode="decimal"
                                aria-label="Custom auto-pay limit in dollars"
                                aria-invalid={!parsed}
                                aria-describedby="limit-terms"
                                value={draft}
                                disabled={disabled}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => onDraft(e.currentTarget.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Escape") {
                                        e.preventDefault();
                                        onDraft();
                                    }
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        if (parsed) onCap(parsed);
                                    }
                                }}
                            />
                            <button
                                type="button"
                                className="link"
                                disabled={disabled}
                                onClick={() => onDraft()}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="link"
                                disabled={disabled || !parsed}
                                onClick={() => onCap(parsed)}
                            >
                                Done
                            </button>
                        </div>
                    ) : (
                        <div className="cap-readout">
                            <button
                                type="button"
                                className="link"
                                aria-label={
                                    "Edit " + budgetText(cap) + " limit"
                                }
                                disabled={disabled || !enabled}
                                onClick={() => onDraft(decimalAmount(cap))}
                            >
                                <strong>{budgetText(cap)}</strong> limit
                                <Icon name="edit" size={14} />
                            </button>
                            {birdwatch ? (
                                <span>Per visit</span>
                            ) : (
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
                            )}
                        </div>
                    )}
                    <Rail
                        dir="ltr"
                        style={{ "--fill": fill * 100 + "%" } as CSSProperties}
                    >
                        <input
                            type="range"
                            min={0}
                            max={last}
                            step={1}
                            value={position}
                            aria-label={
                                birdwatch
                                    ? "Spending limit"
                                    : "Auto-pay spending limit"
                            }
                            aria-valuetext={
                                birdwatch
                                    ? budgetText(cap) + " total including fees"
                                    : budgetText(cap) +
                                      " total, covers " +
                                      drinks(cap) +
                                      " with fees"
                            }
                            aria-describedby={
                                birdwatch && !editing
                                    ? undefined
                                    : "limit-terms"
                            }
                            disabled={disabled || !enabled || editing}
                            onChange={(event) => {
                                const units =
                                    scale[event.currentTarget.valueAsNumber];
                                if (isValidCap(units)) onCap(units);
                            }}
                        />
                        <div>
                            {marks.map((value) => (
                                <button
                                    key={String(value)}
                                    type="button"
                                    className="link"
                                    disabled={disabled || !enabled || editing}
                                    style={{
                                        left:
                                            (scale.indexOf(value) / last) *
                                                100 +
                                            "%",
                                    }}
                                    aria-pressed={cap === value}
                                    onClick={() => onCap(value)}
                                >
                                    {budgetText(value)}
                                </button>
                            ))}
                        </div>
                    </Rail>
                    {editing ? (
                        <small id="limit-terms">
                            Enter $0.05 to $15 in $0.005 steps.
                        </small>
                    ) : (
                        !birdwatch && (
                            <small id="limit-terms">
                                {review
                                    ? "Review the full " +
                                      budgetText(cap) +
                                      " limit, fees included. "
                                    : "Includes this drink and fees. "}
                                {remembered
                                    ? "Valid for 7 days on this browser."
                                    : "Ends in 15 minutes or on exit."}
                            </small>
                        )
                    )}
                    {!editing && topUp && (
                        <button
                            className="link top-up"
                            type="button"
                            disabled={disabled || !enabled}
                            onClick={topUp}
                        >
                            <Icon name="shuffle" size={15} />
                            Add funds from another chain
                        </button>
                    )}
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
    @media (prefers-reduced-motion: no-preference) {
        input,
        input::before {
            transition: transform var(--oc-standard) var(--oc-ease),
                background-color var(--oc-fast);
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
    .cap-editor,
    .cap-readout,
    .cap-readout span {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: ${base.font.size.md}px;
        color: var(--oc-secondary);
    }
    .cap-readout,
    .cap-editor {
        justify-content: space-between;
        padding: 8px 0 0;
        min-height: 50px;
    }
    .cap-readout .link,
    .cap-editor .link {
        min-height: 42px;
        gap: 5px;
    }
    .cap-readout .link {
        color: var(--oc-secondary);
    }
    .cap-readout .link:hover,
    .cap-editor .link:last-child,
    .top-up {
        color: ${base.color.selectionEnd};
    }
    .top-up {
        min-height: 38px;
        font-size: ${base.font.size.md}px;
    }
    .cap-editor input {
        flex: 1;
        min-width: 0;
        border: 0;
        padding: 0;
        border-bottom: 1px solid var(--oc-line-strong);
        font-family: inherit;
        background: transparent;
    }
    .cap-editor input,
    strong {
        color: var(--oc-ink);
        font-size: 26px;
        line-height: 1;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.04em;
    }
    .cap-readout span svg {
        transform: rotate(12deg);
    }
    && small {
        display: block;
        margin-top: 4px;
        line-height: 1.4;
    }
    @media (max-height: 620px) {
        .cap-readout,
        .cap-editor {
            padding: 0;
            min-height: 38px;
        }
        .cap-readout .link,
        .cap-editor .link,
        .top-up {
            min-height: 36px;
        }
        && small {
            margin-top: 0;
        }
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
        position: relative;
        height: 36px;
        margin: -5px 10px 0;
    }
    && > div .link {
        position: absolute;
        transform: translateX(-50%);
        min-width: 38px;
        min-height: 36px;
        justify-content: center;
        font-size: ${base.font.size.md}px;
        color: var(--oc-secondary);
    }
    && > div .link:first-child {
        transform: translateX(-10px);
        justify-content: flex-start;
    }
    && > div .link:last-child {
        transform: translateX(calc(-100% + 10px));
        justify-content: flex-end;
    }
    && > div .link:hover:enabled,
    && > div .link[aria-pressed="true"] {
        color: ${base.color.selectionEnd};
    }
    @media (max-height: 620px) {
        > div {
            height: 30px;
        }
        && > div .link {
            min-height: 30px;
        }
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
