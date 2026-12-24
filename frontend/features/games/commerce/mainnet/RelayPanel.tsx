import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { relaySources, validRelayInput } from "./relayFunding";

// A funding request never contains an allowance, an order, or a callback.
export type FundingRoute = {
    owner: string;
    sourceId?: number;
    amount: string;
    opened?: boolean;
};

export function RelayPanel({
    route,
    disabled,
    change,
}: {
    route: FundingRoute;
    disabled: boolean;
    change: (route: FundingRoute) => void;
}) {
    const { owner, sourceId, amount, opened } = route;
    const source = relaySources.find(({ id }) => id === sourceId);
    const invalid = !validRelayInput(amount);
    return (
        <Panel>
            {opened ? (
                <>
                    <p role="status">
                        Check your {source.name} transfer in Relay. We’ll
                        refresh your OUSD balance when you return. A transfer
                        may take a few minutes.
                    </p>
                    <button
                        type="button"
                        disabled={disabled}
                        className="link"
                        onClick={() => change({ ...route, opened: false })}
                    >
                        <Icon name="back" size={16} />
                        Review route again
                    </button>
                </>
            ) : (
                <>
                    <div>
                        <p id="source-network">Send USDC from</p>
                        <div
                            className="shortcuts sources"
                            role="group"
                            aria-labelledby="source-network"
                        >
                            {relaySources.map(({ name, id }) => (
                                <button
                                    key={id}
                                    type="button"
                                    className="link"
                                    disabled={disabled}
                                    aria-pressed={sourceId === id}
                                    onClick={() =>
                                        change({ ...route, sourceId: id })
                                    }
                                >
                                    {name}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="entry">
                            <input
                                aria-label="USDC to send"
                                autoComplete="off"
                                inputMode="decimal"
                                disabled={disabled}
                                value={amount}
                                placeholder="0.00"
                                style={{
                                    width:
                                        Math.max(
                                            4,
                                            Math.min(amount.length, 6)
                                        ) + "ch",
                                }}
                                onFocus={(event) =>
                                    event.currentTarget.select()
                                }
                                onChange={(event) =>
                                    change({
                                        ...route,
                                        amount: event.target.value
                                            .replace(",", ".")
                                            .replace(/^\./, "0."),
                                    })
                                }
                                aria-invalid={invalid}
                                aria-describedby="relay-fees"
                            />
                            <span>USDC</span>
                        </label>
                        <div
                            className="shortcuts presets"
                            role="group"
                            aria-label="USDC amounts"
                        >
                            {["1", "5", "10", "15"].map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    className="link"
                                    aria-pressed={
                                        !invalid &&
                                        Number(amount) === Number(preset)
                                    }
                                    disabled={disabled}
                                    onClick={() =>
                                        change({ ...route, amount: preset })
                                    }
                                >
                                    ${preset}
                                </button>
                            ))}
                        </div>
                    </div>
                    <p id="relay-fees">
                        {invalid
                            ? "Enter 0.05 to 15 USDC with up to two decimals."
                            : "Review fees and minimums on Relay. Allow for gas on the sending chain."}
                    </p>
                </>
            )}
            <div className="destination">
                <span>
                    <Icon name="wallet" size={18} />
                    Receive OUSD on Tempo
                </span>
                <code dir="ltr">{owner}</code>
                <p>
                    Verify this address in Relay. Your auto-pay limit stays the
                    same.
                </p>
            </div>
        </Panel>
    );
}

const Panel = styled.div`
    display: grid;
    gap: var(--gap);
    .sources,
    .presets {
        margin-top: 8px;
    }
    && .sources {
        display: grid;
        grid-template-columns: repeat(12, minmax(0, 1fr));
        gap: 6px;
    }
    && .sources .link {
        grid-column: span 3;
        min-height: 38px;
        padding-inline: 2px;
        font-size: ${base.font.size.md}px;
    }
    && .sources .link:nth-child(n + 5) {
        grid-column: span 4;
    }
    && .shortcuts .link[aria-pressed="true"] {
        color: ${base.color.selectionEnd};
        border-color: currentColor;
    }
    .destination {
        display: grid;
        gap: 6px;
        padding-top: var(--pad);
        border-top: 1px solid var(--oc-line);
    }
    .destination span {
        display: flex;
        gap: 8px;
        align-items: center;
    }
    @media (max-height: 760px) {
        gap: 8px;
        && .destination {
            gap: 2px;
            padding: 6px 10px;
        }
        .presets,
        .sources {
            margin-top: 4px;
        }
        && .shortcuts .link {
            min-height: 34px;
        }
        && .entry input {
            padding: 0;
            font-size: 26px;
        }
        && code {
            line-height: 1.3;
        }
    }
`;
