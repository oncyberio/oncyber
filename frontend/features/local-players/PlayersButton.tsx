import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { useLocalPlayers } from "./LocalPlayers";

export default function PlayersButton() {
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
