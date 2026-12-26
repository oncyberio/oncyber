import React from "react";
import styled from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import {
    rangeText,
    type GameSetting,
    type GameSettingValue,
} from "../contract/gameSettings";
import {
    dockChoice,
    dockFocus,
    dockSwitch,
    dockRowSize,
} from "@features/content-host/dockPanelStyles";
import { moveMenuFocus } from "./gameControls";

/**
 * Games provide labels and values. The host owns the controls and focus.
 */
export default function GameSettingsList({
    settings,
    onChange,
}: {
    settings: GameSetting[];
    onChange(id: string, value: GameSettingValue): void;
}) {
    return (
        <List
            onKeyDown={(event) => {
                // Arrows walk the rows; on a slider they move the slider.
                const target = event.target as HTMLElement;
                if (target.tagName !== "BUTTON") return;
                if (
                    target.getAttribute("role") === "radio" &&
                    ["ArrowLeft", "ArrowRight"].includes(event.key)
                ) {
                    event.preventDefault();
                    const options = Array.from(
                        target.parentElement.querySelectorAll<HTMLButtonElement>(
                            "button"
                        )
                    );
                    const next =
                        options.indexOf(target as HTMLButtonElement) +
                        (event.key === "ArrowLeft" ? -1 : 1);
                    const choice =
                        options[(next + options.length) % options.length];
                    choice.focus();
                    choice.click();
                    return;
                }
                moveMenuFocus(event);
            }}
        >
            {settings.map((setting) =>
                setting.kind === "toggle" ? (
                    <button
                        key={setting.id}
                        type="button"
                        role="switch"
                        aria-checked={setting.value}
                        className="setting-row"
                        onClick={() => onChange(setting.id, !setting.value)}
                    >
                        <span>{setting.label}</span>
                    </button>
                ) : setting.kind === "choice" ? (
                    <section
                        key={setting.id}
                        role="radiogroup"
                        aria-label={setting.label}
                    >
                        <h3>{setting.label}</h3>
                        <div className="choices">
                            {setting.options.map((option) => (
                                <button
                                    key={option.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={setting.value === option.id}
                                    className="setting-row"
                                    onClick={() =>
                                        onChange(setting.id, option.id)
                                    }
                                >
                                    <span>{option.label}</span>
                                </button>
                            ))}
                        </div>
                    </section>
                ) : (
                    <section key={setting.id}>
                        <label htmlFor={`game-setting-${setting.id}`}>
                            <span>{setting.label}</span>
                            <output>{rangeText(setting)}</output>
                        </label>
                        <input
                            id={`game-setting-${setting.id}`}
                            type="range"
                            min={setting.min}
                            max={setting.max}
                            step={setting.step}
                            style={
                                {
                                    "--position":
                                        ((setting.value - setting.min) /
                                            (setting.max - setting.min)) *
                                            100 +
                                        "%",
                                } as React.CSSProperties
                            }
                            value={setting.value}
                            aria-valuetext={rangeText(setting)}
                            onChange={(event) =>
                                onChange(
                                    setting.id,
                                    Number(event.currentTarget.value)
                                )
                            }
                        />
                    </section>
                )
            )}
        </List>
    );
}

const thumb = `
    width: 17px;
    height: 17px;
    border: 0;
    border-radius: 50%;
    background: ${base.color.paper};
`;
const track = `
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(to right, ${base.color.paper} var(--position), ${base.color.line.strong} var(--position));
`;

const List = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    font-size: ${base.font.size.body}px;
    letter-spacing: -0.01em;
    > * + * {
        border-top: 1px solid ${base.color.line.soft};
        padding-top: 10px;
        margin-top: 10px;
    }
    section {
        display: grid;
        gap: 8px;
        grid-template-columns: minmax(0, 1fr);
    }
    h3,
    label,
    button {
        overflow-wrap: anywhere;
        unicode-bidi: isolate;
        font: inherit;
    }
    h3,
    label {
        margin: 0;
    }
    label,
    [role="switch"] {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
    }
    output {
        color: ${lobby.color.secondary};
        font-size: ${base.font.size.md}px;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
    }
    [role="switch"] {
        ${dockRowSize}
        border: 0;
        background: none;
        color: inherit;
        text-align: left;
        padding: 0;
        ${dockSwitch}
        ${dockFocus}
    }
    [role="switch"]:not(:first-child) {
        border-top: 1px solid ${base.color.line.soft};
    }
    [role="switch"] + * {
        margin-top: 0;
    }
    .choices {
        display: grid;
        gap: 8px;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 76px), 1fr));
        &:has(> button:nth-child(5)) {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    }
    .choices button {
        ${dockChoice}
    }
    input[type="range"] {
        appearance: none;
        min-width: 0;
        width: 100%;
        height: 28px;
        margin: 0;
        background: transparent;
        cursor: pointer;
        border-radius: ${base.radius.control}px;
        ${dockFocus}
    }
    input[type="range"]::-webkit-slider-runnable-track {
        ${track}
    }
    input[type="range"]::-moz-range-track {
        ${track}
    }
    input[type="range"]::-webkit-slider-thumb {
        appearance: none;
        margin-top: -6.5px;
        ${thumb}
    }
    input[type="range"]::-moz-range-thumb {
        ${thumb}
    }
`;
