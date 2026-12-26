import {
    UtilityStack,
    UtilityButton,
} from "@features/content-host/NativeVisitorPanel";
import { UserContext } from "@components/context/UserContext";
import PersonPortrait from "@features/lobby/PersonPortrait";
import Icon from "@features/landing-carousel/components/Icon";
import { voiceRequestView } from "@features/content-host/SpaceVoiceRequests";
import { dockMetrics } from "@features/content-host/dockPanelStyles";
import { baseTokens as base } from "@styles/tokens";
import { useContext, useEffect } from "react";
import styled from "styled-components";
import { usePanel } from "../../context/PanelProvider";
import Anon from "../Anon";
import Spinner from "@ui/components/Spinner";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { CHAT_TYPES } from "@components/_3DExhibit-v2/context/hooks/useChat";
import NoVoiceRequest from "./NotFound";

export default function VoiceRequests() {
    const { user: _user } = useContext(UserContext);

    const { voice, chat, room } = useMultiplayer();

    const {
        voiceRequests,
        markAllVoiceReqsAsRead,
        admin_acceptUserVoicePermissionRequest,
        admin_rejectUserVoicePermissionRequest,
    } = voice;

    const { pushMessage } = chat;

    const { selectedUser, toggleAuth } = usePanel();

    useEffect(() => {
        if (room.isMod && voiceRequests?.some((req) => !req.wasRead)) {
            markAllVoiceReqsAsRead();
        }
    }, [room.isMod, voiceRequests]);

    function handleDecline(user) {
        admin_rejectUserVoicePermissionRequest(user.sessionId);
    }

    async function handleAccept(user) {
        const result = await admin_acceptUserVoicePermissionRequest(
            user.sessionId
        );

        if (result.success === false) {
            pushMessage(result.error, CHAT_TYPES.ALERT.label);
        }
    }

    if (!room.isMod) return null;
    if (
        (!_user.id && !selectedUser?.userId) ||
        // anon
        (selectedUser?.userData &&
            selectedUser?.userData?.username ===
                selectedUser?.userData?.walletId)
    )
        return <Anon onConnect={toggleAuth} />;

    if (!voiceRequests?.length) return <NoVoiceRequest />;

    return (
        <Container>
            {voiceRequests.map((request) => {
                const { user, status } = request;
                const { name, avatar, sharing, sessionId } =
                    voiceRequestView(request);
                const action = sharing ? "sharing" : "voice";
                return (
                    <RequestWrapper key={sessionId}>
                        <PersonPortrait
                            name={name}
                            avatar={avatar}
                            size={dockMetrics.portrait}
                        />
                        <div className="request-name">
                            <strong>{name}</strong>
                            <small>
                                {sharing ? "Share screen or audio" : "Speak"}
                            </small>
                        </div>
                        {status === "submitting" ? (
                            <span
                                role="status"
                                aria-label={`Responding to ${name}`}
                            >
                                <Spinner
                                    style={{ width: "20px", height: "20px" }}
                                />
                            </span>
                        ) : (
                            <>
                                <UtilityButton
                                    type="button"
                                    $primary
                                    aria-label={`Accept ${action} request from ${name}`}
                                    title={`Accept ${action} request`}
                                    onClick={() => handleAccept(user)}
                                >
                                    <Icon name="check" size={19} />
                                </UtilityButton>
                                <UtilityButton
                                    type="button"
                                    aria-label={`Decline ${action} request from ${name}`}
                                    title={`Decline ${action} request`}
                                    onClick={() => handleDecline(user)}
                                >
                                    <Icon name="close" size={18} />
                                </UtilityButton>
                            </>
                        )}
                    </RequestWrapper>
                );
            })}
        </Container>
    );
}

const Container = styled(UtilityStack)`
    gap: 0;
`;

const RequestWrapper = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 0;
    & + & {
        border-top: 1px solid ${base.color.line.subtle};
    }
    .request-name {
        display: grid;
        flex: 1;
        min-width: 0;
        strong {
            font-size: ${base.font.size.body}px;
            font-weight: ${base.font.weight.medium};
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        small {
            color: ${base.color.secondary};
            font-size: 13px;
        }
    }
    button {
        display: grid;
        place-items: center;
        padding: 0;
        flex: none;
        border-radius: 50%;
        width: 40px;
        height: 40px;
        @media (max-width: 680px), (pointer: coarse) {
            width: 44px;
            height: 44px;
        }
    }
`;
