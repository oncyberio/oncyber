import { shownName } from "@utils/guestIdentity";
import { useCyberTranslation } from "@components/context/I18nContext";

import { useOnClickOutside } from "@components/hooks/useClickOutside";
import { useEventCallback } from "@components/hooks/useEventCallback";

import { CHAT_TYPES } from "@components/_3DExhibit-v2/context/hooks/useChat";
import { AdminVoiceCommand } from "@components/_3DExhibit-v2/context/hooks/useVoice";

import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";

import { useWorld } from "@components/_3DExhibit-v2/hooks/useWorld";

import { GET_USER_INFO } from "@components/_3DExhibit-v2/three/factory/multiplayer/constants";

import PersonPortrait from "@features/lobby/PersonPortrait";
import { dockFocus, dockMetrics } from "@features/content-host/dockPanelStyles";

import IconImg from "@ui/components/IconImg";

import Spinner from "@ui/components/Spinner";
import { delay } from "@utils/js";
import { EventCallbacks, Events } from "@utils/voiceChat/types";

import { useEffect, useRef, useState } from "react";

import styled, { css } from "styled-components";

import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";

import UserDropdown from "./UserDropdown";

export default function User({
    avatarSrc,
    username,
    userId,
    setSelectedUser,
    user,
    setCurrentTab,
    addModalTogglerRef,
    sceneContainer,
}) {
    const { chat, voice, room } = useMultiplayer();

    const { voiceUsers, admin_setUserVoice, voiceService } = voice;

    const { isMod } = room;

    const { pushMessage } = chat;

    const world = useWorld();

    const dropTargetRef = useRef(null);

    const { t } = useCyberTranslation();

    const [loading, setLoading] = useState<AdminVoiceCommand>(null);

    const [isDropdownShowing, setDropdownShowing] = useState(false);

    const { clickRef, addTogglerRef } = useOnClickOutside({
        handler: () => {
            setDropdownShowing(false);
        },
    });

    const avatarRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        //
        if (voiceService == null) return;

        const handleVolumeIndicator: EventCallbacks["VOLUME_INDICATOR"] = ({
            channel,
            volumes,
        }) => {
            if (channel !== "mic" || avatarRef.current == null) return;

            let _isSpeaking = false;

            const vol = volumes[user?.sessionId];

            if (vol?.isActive) {
                _isSpeaking = true;
            }

            avatarRef.current.classList.toggle("speaking", _isSpeaking);
        };

        voiceService.on(Events.VOLUME_INDICATOR, handleVolumeIndicator);

        return () => {
            voiceService.off(Events.VOLUME_INDICATOR, handleVolumeIndicator);
        };
        //
    }, [user?.sessionId, voiceService]);

    function handleOpenProfile() {
        // we don't open anon profiles
        if (user?.userData?.username === user?.userData?.walletId) return;

        setSelectedUser(user);

        setCurrentTab("profile-explore");
    }

    const handleMute = useEventCallback(async (action: AdminVoiceCommand) => {
        if (!isMod) return;
        if (loading) return;

        if (!voiceUsers[user.sessionId]) return;

        try {
            setLoading(action);

            const response = world.current.handleCommand({
                type: GET_USER_INFO,
                payload: {
                    username,

                    sessionId: user.sessionId,
                },
            }) as any;

            if (!response.success) {
                pushMessage(t`NO_USER_FOUND`, CHAT_TYPES.ALERT.label);

                return;
            }

            await admin_setUserVoice(response.userPayload.sessionId, action);

            await delay(2000);

            //
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(null);
        }
    }, []);

    const voiceUser = voiceUsers[user.sessionId];
    const isPlaying = voiceUser?.isPlaying;
    const isUsingMic = voiceUser && !voiceUser.isMuted;

    const withLoadingState = (
        type: AdminVoiceCommand,
        element: JSX.Element
    ) => {
        if (type === loading) {
            return (
                <Spinner
                    style={{
                        width: "16px",
                        height: "16px",
                        margin: "10px",
                    }}
                />
            );
        }

        return element;
    };

    const name = shownName(username || userId);
    const canOpenProfile =
        user?.userData?.username !== user?.userData?.walletId;
    return (
        <UserWrapper>
            <button
                type="button"
                className="profile"
                disabled={!canOpenProfile}
                onClick={handleOpenProfile}
            >
                <AvatarWrapper ref={avatarRef}>
                    <PersonPortrait
                        name={name}
                        avatar={avatarSrc}
                        size={dockMetrics.portrait}
                    />
                </AvatarWrapper>
                <span className="title">{name}</span>
            </button>

            {(room.sessionId !== user.sessionId || isMod) && (
                <div>
                    {isMod &&
                        voiceUser &&
                        room.sessionId !== user.sessionId && (
                            <AudioWrapper>
                                {isPlaying &&
                                    withLoadingState(
                                        AdminVoiceCommand.STOP_SHARED_STREAM,
                                        <button
                                            type="button"
                                            disabled={!!loading}
                                            title={t`STOP_USER_SHARED_AUDIO_STREAM`}
                                            aria-label={
                                                t`STOP_USER_SHARED_AUDIO_STREAM` +
                                                " · " +
                                                name
                                            }
                                            onClick={() =>
                                                handleMute(
                                                    AdminVoiceCommand.STOP_SHARED_STREAM
                                                )
                                            }
                                        >
                                            <IconImg
                                                size={17}
                                                name="broadcasting"
                                                mode="light"
                                            />
                                        </button>
                                    )}
                                {withLoadingState(
                                    AdminVoiceCommand.MUTE_MIC,
                                    <button
                                        type="button"
                                        disabled={!isUsingMic || !!loading}
                                        title={t`MUTE_USER_MIC`}
                                        aria-label={
                                            t`MUTE_USER_MIC` + " · " + name
                                        }
                                        onClick={() =>
                                            handleMute(
                                                AdminVoiceCommand.MUTE_MIC
                                            )
                                        }
                                    >
                                        <IconImg
                                            size={17}
                                            name={
                                                isUsingMic ? "mic" : "mic-off"
                                            }
                                            mode="light"
                                        />
                                    </button>
                                )}
                                {withLoadingState(
                                    AdminVoiceCommand.REVOKE_AUDIO_PERMISSION,
                                    <button
                                        type="button"
                                        disabled={!!loading}
                                        title={t`REVOKE_USER_AUDIO_PERMISSION`}
                                        aria-label={
                                            t`REVOKE_USER_AUDIO_PERMISSION` +
                                            " · " +
                                            name
                                        }
                                        onClick={() =>
                                            handleMute(
                                                AdminVoiceCommand.REVOKE_AUDIO_PERMISSION
                                            )
                                        }
                                    >
                                        <IconImg
                                            size={17}
                                            name="user-x"
                                            mode="light"
                                        />
                                    </button>
                                )}
                            </AudioWrapper>
                        )}

                    <div style={{ position: "relative" }} ref={dropTargetRef}>
                        <button
                            type="button"
                            className="person-more"
                            aria-label={`Manage ${name}`}
                            aria-haspopup="menu"
                            aria-expanded={isDropdownShowing}
                            onClick={() =>
                                setDropdownShowing((state) => !state)
                            }
                            ref={(el) => addTogglerRef("parent", el)}
                        >
                            •••
                        </button>

                        {isDropdownShowing ? (
                            <UserDropdown
                                dropTargetRef={dropTargetRef}
                                onClose={() => {
                                    setDropdownShowing(false);
                                    dropTargetRef.current
                                        ?.querySelector("button")
                                        ?.focus();
                                }}
                                clickRef={clickRef}
                                addModalTogglerRef={addModalTogglerRef}
                                sceneContainer={sceneContainer}
                                user={user}
                            />
                        ) : null}
                    </div>
                </div>
            )}
        </UserWrapper>
    );
}

/** A quiet "•••", as in the lobby's People panel. */
export const personMore = css`
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: ${base.color.muted};
    font-size: 9px;
    letter-spacing: 0.5px;
    line-height: 1;
    cursor: pointer;
    &:hover,
    &[aria-expanded="true"] {
        background: ${base.color.line.faint};
        color: ${lobby.color.ink};
    }
    ${dockFocus}
`;

const UserWrapper = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 46px;
    padding: 4px 2px;
    box-sizing: border-box;

    & + & {
        border-top: 1px solid ${base.color.line.faint};
    }

    & > div {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
    }

    .profile {
        display: flex;
        align-items: center;
        min-width: 0;
        flex: 1;
        gap: 10px;
        background: transparent;
        padding: 0;
        border: 0;
        border-radius: ${base.radius.control}px;
        color: inherit;
        cursor: pointer;
        &:disabled {
            cursor: default;
            opacity: 1;
        }
        ${dockFocus}
    }

    .title {
        min-width: 0;
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: ${base.font.size.body}px;
        font-weight: 400;
    }

    .person-more {
        ${personMore}
    }
`;

const AvatarWrapper = styled.div`
    display: flex;
    flex: none;
    border-radius: 50%;
    outline: 2px solid transparent;
    outline-offset: 1px;
    background: ${base.color.line.faint};

    &.speaking {
        outline-color: ${lobby.color.micOn};
    }
`;

const AudioWrapper = styled.div`
    display: flex;
    align-items: center;

    button {
        ${personMore}
        opacity: 0.8;
        &:hover {
            opacity: 1;
        }
        &:disabled {
            cursor: default;
            opacity: 0.45;
            background: transparent;
        }
    }
`;
