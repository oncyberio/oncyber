import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { useLocalPlayers } from "./LocalPlayers";

export default function PlayersButton({
    compact = false,
}: {
    compact?: boolean;
}) {
    const local = useLocalPlayers();
    const { t } = useCyberTranslation();
    if (!local) return null;
    const {
        session: { players },
        devices,
        open,
    } = local;
    const joined = players.length > 0;
    const disconnected = players.some((p) => !devices.includes(p.controller));
    if (compact) {
        const label = disconnected
            ? t("Reconnect a controller")
            : joined
            ? t("{count} local players", { count: players.length + 1 })
            : t("Add local player");
        return (
            <button
                type="button"
                data-local-launch=""
                className="plain"
                aria-haspopup="dialog"
                onClick={() => open()}
            >
                <span className="play-art">
                    <svg
                        width="31"
                        height="27"
                        viewBox="0 0 32 26"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <path d="M10 5h12c4 0 5.4 2 6.4 6.5l1.5 7.5c.8 4-2.9 6-5.6 3l-3.2-4H11l-3.2 4c-2.7 3-6.4 1-5.6-3l1.5-7.5C4.6 7 6 5 10 5Z" />
                        <path d="M7 11.5h6M10 8.5v6M7 2h4m10 0h4" />
                        <path d="M20.5 12.5h.1m3.2-3h.1" strokeWidth="2.5" />
                    </svg>
                    <Icon name={joined ? "edit" : "plus"} size={18} />
                </span>
                <strong>{t("Play locally")}</strong>
                <span className="play-sub">{label}</span>
            </button>
        );
    }
    return (
        <Launch
            type="button"
            data-local-launch=""
            aria-haspopup="dialog"
            onClick={() => open()}
        >
            <span className="device">
                <Icon name="game" size={26} />
            </span>
            <span>
                <strong>
                    {t(
                        joined ? "{count} local players" : "Play on one screen",
                        { count: players.length + 1 }
                    )}
                </strong>
                <small>
                    {disconnected
                        ? t("Reconnect a controller")
                        : joined
                        ? players.map((p) => p.name).join(", ")
                        : t("Add a controller")}
                </small>
            </span>
            <span className="edit">
                {t(joined ? "Manage" : "Add local player")}
                <Icon name={joined ? "forward" : "plus"} size={16} />
            </span>
        </Launch>
    );
}

const Launch = styled.button`
    &&&& {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        text-align: left;
        width: 100%;
        gap: 12px;
        margin: 16px 0;
        padding: 14px;
        color: ${base.color.white};
        background: ${base.color.line.subtle};
        border: 1px solid var(--oc-line-strong);
        border-radius: ${base.radius.card}px;
        cursor: pointer;
        font: 400 15px/1.3 var(--oc-font);
        letter-spacing: -0.02em;
        &:hover {
            background: var(--oc-hover);
        }
    }
    .device,
    .edit {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex: none;
    }
    .edit {
        font-size: 13px;
        margin-left: auto;
        max-width: 50%;
        white-space: normal;
        overflow-wrap: anywhere;
    }
    span:nth-child(2) {
        min-width: 0;
    }
    strong {
        font-weight: 500;
    }
    && small {
        display: block;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: 13px;
        color: ${landingTokens.console.secondary};
        margin-top: 3px;
    }
    .people-party &&&& {
        gap: 8px;
        padding: 12px;
        font-size: 14px;
        .device {
            display: none;
        }
    }
    @media (max-width: 440px) {
        &&&& {
            gap: 8px;
            padding: 12px;
            font-size: 14px;
        }
        .device {
            display: none;
        }
    }
`;
