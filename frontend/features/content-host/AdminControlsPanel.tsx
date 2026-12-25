import React, { useEffect, useRef } from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { moveMenuFocus } from "@features/games/interface/gameControls";
import Icon from "@features/landing-carousel/components/Icon";
import { panelIconInk } from "@features/lobby/lobbyPanelStyles";
import { ExperienceIcon } from "./ExperienceShell";
import NativeVisitorPanel, { UtilityRow } from "./NativeVisitorPanel";

export const ADMIN_CONTROLS = "Admin controls";

type AdminAction = {
    label: string;
    icon: string;
    count?: number;
    disabled?: boolean;
    onClick(): void;
};

/** Only the host supplies these actions. Counts can change while a child is open. */
export default function AdminControlsPanel({
    actions,
    initialAction,
    ...navigation
}: {
    actions: AdminAction[];
    initialAction?: string;
    onBack(): void;
    onClose(): void;
    returnFocusRef: React.RefObject<HTMLButtonElement>;
}) {
    const list = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const enabled =
            list.current?.querySelectorAll<HTMLButtonElement>("button:enabled");
        const previous = Array.from(enabled || []).find(
            (button) => button.dataset.action === initialAction
        );
        (previous || enabled?.[0])?.focus();
    }, [initialAction]);

    return (
        <NativeVisitorPanel title={ADMIN_CONTROLS} {...navigation}>
            <Actions ref={list} onKeyDown={moveMenuFocus}>
                {actions.map(({ label, icon, count, disabled, onClick }) => (
                    <UtilityRow
                        key={icon}
                        type="button"
                        data-action={label}
                        aria-label={count ? `${label} · ${count}` : label}
                        disabled={disabled}
                        onClick={onClick}
                    >
                        <ExperienceIcon name={icon} size={18} />
                        <span className="action-label">{label}</span>
                        {!!count && <small>{count}</small>}
                        <Icon name="forward" size={16} />
                    </UtilityRow>
                ))}
            </Actions>
        </NativeVisitorPanel>
    );
}

const Actions = styled.div`
    ${panelIconInk}
    display: grid;
    gap: 8px;
    button {
        min-height: 52px;
    }
    .action-label {
        flex: 1;
    }
    small {
        padding: 2px 8px;
        border-radius: 99px;
        background: ${base.color.line.soft};
        color: ${base.color.ink};
        font-variant-numeric: tabular-nums;
    }
`;
