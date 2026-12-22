import React, { useRef, useState } from "react";
import { address, fundingAmount } from "./terms";

export { fundingAmount };

const initialAmount = "0.10";
const presets = [initialAmount, "1", "5", "10"];

// A local preference only. Keep raw account IDs out of storage keys.
function preferenceKey(account: string) {
    const id = address(account) ? account.toLowerCase() : account;
    let hash = 0xcbf29ce484222325n;
    for (let i = 0; i < id.length; i++)
        hash = BigInt.asUintN(
            64,
            (hash ^ BigInt(id.charCodeAt(i))) * 0x100000001b3n
        );
    return "oncyber:tempo:funding:v1:" + hash.toString(16);
}

export function savedFundingAmount(account?: string | null): string {
    try {
        if (account)
            return (
                fundingAmount(localStorage.getItem(preferenceKey(account))) ??
                initialAmount
            );
    } catch {
        // Storage may be blocked even when the wallet is available.
    }
    return initialAmount;
}

export function rememberFundingAmount(
    account: string | null | undefined,
    value: string
) {
    if (!account || !fundingAmount(value)) return;
    try {
        localStorage.setItem(preferenceKey(account), value);
    } catch {
        // A preference must never block checkout.
    }
}

export function FundingChoices({
    value,
    onChange,
    disabled,
}: {
    value: string;
    onChange(value: string): void;
    disabled?: boolean;
}) {
    const [custom, setCustom] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const editing = custom || !presets.includes(value);
    const invalid = value !== "" && !fundingAmount(value);
    return (
        <div className="breakdown" role="group" aria-label="Amount to add">
            <div className="shortcuts">
                {presets.map((amount) => (
                    <button
                        key={amount}
                        type="button"
                        className="link"
                        disabled={disabled}
                        aria-pressed={!editing && value === amount}
                        onClick={() => {
                            setCustom(false);
                            onChange(amount);
                        }}
                    >
                        ${amount}
                    </button>
                ))}
                <button
                    type="button"
                    className="link"
                    disabled={disabled}
                    aria-pressed={editing}
                    onClick={() => {
                        if (editing) return input.current?.select();
                        setCustom(true);
                        onChange("");
                    }}
                >
                    Other
                </button>
            </div>
            {editing && (
                <div className="entry">
                    <input
                        ref={input}
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label="Custom amount in USD"
                        aria-invalid={invalid || undefined}
                        aria-describedby={invalid ? "funding-error" : undefined}
                        disabled={disabled}
                        placeholder="0.00"
                        autoFocus={custom}
                        value={value}
                        style={{ width: Math.max(4, value.length) + "ch" }}
                        onChange={(event) => {
                            setCustom(true);
                            onChange(
                                event.target.value
                                    .replace(",", ".")
                                    .replace(/^\./, "0.")
                                    .replace(/^0+(?=\d)/, "")
                            );
                        }}
                    />
                    <span>USD</span>
                </div>
            )}
            {invalid && (
                <small id="funding-error" role="status">
                    Enter a positive amount with up to 6 decimal places.
                </small>
            )}
        </div>
    );
}
