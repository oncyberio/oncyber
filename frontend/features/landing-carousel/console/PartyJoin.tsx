import { useContext, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { UserContext } from "@components/context/UserContext";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { ActionButton } from "@styles/brand";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";
import Pairing from "@features/local-players/Pairing";
import Icon from "../components/Icon";
import { avatarStill, localCharacter, restoreOutfit } from "./AvatarLooks";

/** The joining pad can navigate only this page of Party. */
export default function PartyJoin({
    controller,
    close,
    complete,
}: {
    controller: number;
    close: () => void;
    complete: () => void;
}) {
    const { t } = useCyberTranslation();
    const { devices, session, nextSlot, host } = useLocalPlayers();
    const account = useContext(UserContext);
    const [character] = useState(() =>
        localCharacter(restoreOutfit(account).character, nextSlot - 2)
    );
    const [scan, setScan] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const section = useRef<HTMLElement>(null);
    const available =
        devices.includes(controller) &&
        controller !== host &&
        !!nextSlot &&
        !session.players.some((player) => player.controller === controller);
    useEffect(() => {
        if (!available) close();
    }, [available, close]);
    useIsoLayoutEffect(() => {
        section.current
            ?.querySelector<HTMLElement>("button:enabled")
            ?.focus({ preventScroll: true });
    }, [scan, error]);
    async function guest() {
        if (busy || !available) return;
        setBusy(true);
        try {
            await session.guest(controller, character.id);
            complete();
        } catch {
            setError(true);
            setBusy(false);
        }
    }
    return (
        <>
            <div className="social-heading">
                <h2 id="social-title">{t("Party and chat")}</h2>
            </div>
            <Join ref={section}>
                {scan && session.pair ? (
                    <>
                        <h3>{t("Sign in with phone")}</h3>
                        <Pairing
                            controller={controller}
                            characterId={character.id}
                            back={() => setScan(false)}
                            complete={complete}
                        />
                    </>
                ) : (
                    <>
                        <div className="join-preview">
                            <img src={avatarStill(character)} alt="" />
                        </div>
                        <div>
                            <h3>
                                {t("Player {number}", { number: nextSlot })}
                            </h3>
                            <p role="status">
                                <Icon name="game" size={18} />
                                {t("Controller connected")}
                            </p>
                        </div>
                        {error && (
                            <p role="alert">
                                {t("Couldn’t update players. Try again.")}
                            </p>
                        )}
                        <ActionButton
                            $variant="white"
                            $shape="pill"
                            data-join-primary=""
                            disabled={busy || !available}
                            onClick={guest}
                        >
                            {t(busy ? "Joining…" : "Play as guest")}
                        </ActionButton>
                        {session.pair && (
                            <ActionButton
                                $shape="pill"
                                disabled={busy || !available}
                                onClick={() => setScan(true)}
                            >
                                <Icon name="scan" size={18} />
                                {t("Sign in with phone")}
                            </ActionButton>
                        )}
                    </>
                )}
            </Join>
        </>
    );
}

const Join = styled.section`
    margin-block: auto;
    padding-block: 16px;
    display: grid;
    text-align: center;
    gap: 10px;
    .join-preview {
        height: clamp(120px, 30dvh, 280px);
        background: radial-gradient(
            ellipse closest-side,
            ${base.color.line.subtle},
            transparent
        );
        margin-bottom: 12px;
    }
    .join-preview img {
        height: 100%;
        width: 100%;
        object-fit: contain;
        filter: drop-shadow(0 8px 10px ${base.color.black});
    }
    h3 {
        margin: 0;
        font: 500 26px/1.14 var(--oc-font);
        letter-spacing: -0.035em;
    }
    && p {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 7px;
        color: ${landingTokens.console.secondary};
        margin: 6px auto 18px;
        font-size: 15px;
        line-height: 1.35;
        text-wrap: balance;
    }
    && button {
        min-height: 48px;
        font-size: 16px;
        white-space: normal;
    }
    .scan {
        display: grid;
        justify-items: center;
        align-content: center;
        margin-top: 14px;
        gap: 10px;
        min-height: 90px;
    }
    .scan img {
        width: min(230px, 60vw, 37dvh);
        aspect-ratio: 1;
        border-radius: 14px;
        background: ${base.color.white};
    }
`;
