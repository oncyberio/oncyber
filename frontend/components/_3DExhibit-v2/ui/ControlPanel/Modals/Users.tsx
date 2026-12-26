import { useCyberTranslation } from "@components/context/I18nContext";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { dockPeopleSearch } from "@features/content-host/dockPanelStyles";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { useState } from "react";
import styled, { css } from "styled-components";
import { usePanel } from "../context/PanelProvider";
import SpaceControl from "./UsersList/SpaceControl";
import User from "./UsersList/User";

export default function UsersList({
    addModalTogglerRef,
    sceneContainer,
    isMobile = false,
}) {
    //
    const { chat } = useMultiplayer();

    const { t } = useCyberTranslation();

    const { admins, users } = chat;

    const { setCurrentTab, setSelectedUser, clickRef } = usePanel();

    const [search, setSearch] = useState("");

    return (
        <Container ref={!isMobile ? clickRef : null} isMobile={isMobile}>
            <label className="people-search">
                <Icon name="search" size={17} />
                <input
                    type="search"
                    placeholder={t`SEARCH_PARTICIPANTS`}
                    aria-label={t`SEARCH_PARTICIPANTS`}
                    autoComplete="off"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </label>

            <SpaceControl setCurrentTab={setCurrentTab} />

            <Users
                id="active_mods"
                title={t`ACTIVE_MODS`}
                setCurrentTab={setCurrentTab}
                setSelectedUser={setSelectedUser}
                search={search}
                users={admins}
                addModalTogglerRef={addModalTogglerRef}
                sceneContainer={sceneContainer}
            />

            <Users
                id="active_users"
                addModalTogglerRef={addModalTogglerRef}
                title={t`ACTIVE_USERS`}
                setCurrentTab={setCurrentTab}
                setSelectedUser={setSelectedUser}
                search={search}
                users={users}
                sceneContainer={sceneContainer}
            />
        </Container>
    );
}

function Users({
    id,
    users,
    search,
    setCurrentTab,
    setSelectedUser,
    title,
    addModalTogglerRef,
    sceneContainer,
}) {
    const { t } = useCyberTranslation();

    const query = search.trim().toLowerCase();
    const matches = users.filter(
        ({ userData, userId }) =>
            !query ||
            (userData.username || userData.walletId || userId || "")
                .toLowerCase()
                .includes(query)
    );
    return (
        <UsersWrapper>
            <Title>
                {title} · {matches.length}
            </Title>

            <div>
                {matches.length > 0 ? (
                    matches.map((user) => {
                        const { userData, userId } = user;
                        const { avatar, username, walletId } = userData;
                        return (
                            <User
                                addModalTogglerRef={addModalTogglerRef}
                                key={user.sessionId || userId}
                                setCurrentTab={setCurrentTab}
                                setSelectedUser={setSelectedUser}
                                userId={userId}
                                avatarSrc={avatar}
                                username={username || walletId || userId}
                                user={user}
                                sceneContainer={sceneContainer}
                            />
                        );
                    })
                ) : (
                    <p className="nousers">
                        {query
                            ? "No matches"
                            : id === "active_mods"
                            ? t`NO_ACTIVE_MODS`
                            : t`NO_ACTIVE_USERS`}
                        .
                    </p>
                )}
            </div>
        </UsersWrapper>
    );
}

/* The same rows, labels and search field as the lobby's People panel. */
const Container = styled.div<{ isMobile: boolean }>`
    padding: 16px;
    color: ${lobby.color.ink};
    /* The space's panel frame already pads its body. */
    [data-native-utility-panel] & {
        padding: 0;
    }

    ${(props) =>
        props.isMobile &&
        css`
            width: 100%;
            padding: 0px;
        `}

    ${dockPeopleSearch}
    .nousers {
        margin: 8px 0 12px;
        color: ${lobby.color.secondary};
        font-size: 14px;
    }
`;

const Title = styled.h3`
    margin: 12px 0 4px;
    color: ${lobby.color.secondary};
    font: ${base.font.weight.medium} 14px/20px ${base.font.sans};
`;

const UsersWrapper = styled.div`
    margin-top: 8px;
    border-top: 1px solid ${base.color.line.subtle};
`;
