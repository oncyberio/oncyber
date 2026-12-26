import { useCyberTranslation } from "@components/context/I18nContext";
import { useLayoutEffect, useRef, type RefObject } from "react";
import styled from "styled-components";
import { aboveDockBottom } from "@features/content-host/experienceChrome";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import { pressedByPad } from "@features/controller/pagePad";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";

// These controls look like the park, but run in Oncyber's document.
// A frame message can invite a quote. It cannot press the priced button.
export function ObservationAction({
    dialog,
    name,
    place,
    price,
    confirmed,
    swapping,
    sent,
    label,
    disabled,
    choose,
    leave,
}: {
    dialog: RefObject<HTMLDialogElement>;
    name: string;
    place: string;
    price?: string;
    confirmed: boolean;
    swapping: boolean;
    /** It is paid for, so leaving no longer calls anything off. */
    sent?: boolean;
    label: string;
    disabled: boolean;
    choose(): void;
    leave(): void;
}) {
    const { t } = useCyberTranslation();
    const action = useRef<HTMLButtonElement>(null);
    const armed = useRef(false);
    const pad = usePadInHand();
    const canObserve = !!price && !disabled && !confirmed;
    useLayoutEffect(() => {
        // Never turn the key that entered Watch, a held key, or a
        // double-click on Refresh into a purchase as the quote appears.
        armed.current = false;
        if (!price) return;
        const timer = setTimeout(() => {
            armed.current = true;
        }, 350);
        return () => clearTimeout(timer);
    }, [price]);
    function activate() {
        if (disabled || confirmed || (price && !armed.current)) return;
        armed.current = false;
        choose();
    }
    return (
        <Actions
            ref={dialog}
            aria-label="Birdwatching"
            data-game-overlay="bird-observation"
            onCancel={(event) => {
                event.preventDefault();
                leave();
            }}
            onKeyDown={(event) => {
                const focusedAction = event.target === action.current;
                // The game uses Space to start watching at a bench. The
                // auto-focused button must not turn it into a native click.
                if (focusedAction && event.key === " ") {
                    event.preventDefault();
                    return;
                }
                // Also while the wallet is at work, when the dialog isn't
                // modal and the browser wouldn't close it by itself.
                if (
                    event.key === "Escape" &&
                    (event.isTrusted || pressedByPad())
                ) {
                    event.preventDefault();
                    leave();
                    return;
                }
                if (
                    !event.isTrusted ||
                    event.defaultPrevented ||
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.nativeEvent.isComposing
                )
                    return;
                if (event.key.toLowerCase() === "e") {
                    event.preventDefault();
                    if (!event.repeat) leave();
                } else if (
                    (canObserve && event.key.toLowerCase() === "o") ||
                    (focusedAction && event.key === "Enter")
                ) {
                    event.preventDefault();
                    if (!event.repeat) activate();
                }
            }}
        >
            <small>{place}</small>
            <strong>{name}</strong>
            <div>
                <button type="button" aria-keyshortcuts="E" onClick={leave}>
                    {pad ? (
                        <PadGlyph name="menu-back" family={pad} />
                    ) : (
                        <kbd aria-hidden="true">E</kbd>
                    )}
                    {sent ? "Walk on" : "Stop watching"}
                </button>
                <button
                    ref={action}
                    type="button"
                    data-observe=""
                    data-confirmed={confirmed || undefined}
                    aria-disabled={disabled}
                    aria-keyshortcuts={canObserve ? "O" : undefined}
                    title={
                        swapping
                            ? "Includes fees. If the bird moves, any converted funds stay in your wallet."
                            : undefined
                    }
                    onClick={(event) => {
                        const pressed = event.isTrusted || pressedByPad();
                        if (pressed && event.detail < 2) activate();
                    }}
                >
                    {confirmed ? (
                        <Icon name="check" size={16} />
                    ) : !price ? null : pad ? (
                        <PadGlyph name="menu-select" family={pad} />
                    ) : (
                        <kbd aria-hidden="true">O</kbd>
                    )}
                    <span aria-live="polite">
                        {confirmed
                            ? "Collected"
                            : price
                            ? t("PAY_PRICE", { price: "$" + price })
                            : label}
                    </span>
                </button>
            </div>
        </Actions>
    );
}

const Actions = styled.dialog`
    position: fixed;
    z-index: 10030;
    inset: auto 0 ${aboveDockBottom};
    margin: 0 auto;
    width: 480px;
    max-width: calc(100vw - 24px);
    border: none;
    padding: 0;
    color: ${base.color.ink};
    background: transparent;
    text-align: center;
    font: 500 13px / 1.2 ${base.font.sans};
    overflow: visible;
    &::backdrop {
        background: transparent;
    }
    small,
    strong {
        display: block;
        text-transform: uppercase;
        text-shadow: ${lobby.header.textShadow};
        overflow-wrap: anywhere;
    }
    small {
        font-size: 11px;
        letter-spacing: 0.14em;
    }
    strong {
        margin: 3px 0 10px;
        font-size: 22px;
        letter-spacing: 0.01em;
    }
    div {
        display: flex;
        justify-content: center;
        flex-wrap: wrap;
        gap: 7px;
    }
    button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        background: ${lobby.glass.sheen}, ${lobby.control.notice};
        border: 1px solid ${base.color.line.default};
        box-shadow: ${lobby.glass.shadow};
        border-radius: 13px;
        color: inherit;
        font: inherit;
        cursor: pointer;
        min-height: 42px;
        max-width: 100%;
        padding: 0 15px;
        white-space: nowrap;
        touch-action: manipulation;
    }
    button:last-child {
        min-width: 233px;
    }
    button:hover {
        border-color: ${base.color.line.hover};
    }
    button:focus-visible {
        border-color: ${base.color.ink};
        outline: none;
    }
    button[aria-disabled="true"] {
        cursor: wait;
    }
    button[data-confirmed] {
        color: ${lobby.color.live};
        cursor: default;
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 20px;
    }
    kbd {
        border-radius: 12px;
        min-width: 20px;
        box-sizing: border-box;
        background: ${base.color.paper};
        color: ${base.color.black};
        font: 600 11px / 20px ${base.font.sans};
        padding-inline: 5px;
    }
    @media (pointer: coarse), (max-width: 440px) {
        kbd {
            display: none;
        }
        button {
            min-height: 44px;
            padding: 0 10px;
        }
        button:last-child {
            min-width: min(185px, 100%);
        }
    }
    @media (max-width: 340px) {
        div {
            flex-direction: column-reverse;
        }
        button {
            width: 100%;
            white-space: normal;
            overflow-wrap: anywhere;
        }
    }
`;
