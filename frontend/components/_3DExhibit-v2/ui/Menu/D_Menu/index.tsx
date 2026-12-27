import { useEffect, useRef, useState } from "react";
import styled, { css } from "styled-components";
import EntryBtn from "./EntryBtn";
import Navigation from "./Navigation";
import { useHotkey } from "@components/hooks/useHotkey";
import {
    MovementHint,
    movementHints,
    type MovementMode,
} from "@features/games/interface/MovementHint";
import useAnalytics from "../shared/useAnalytics";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { useRouter } from "next/router";
import { getUser } from "@utils/saveToDb";

function eventFire(el, etype) {
    if (el.fireEvent) {
        el.fireEvent("on" + etype);
    } else {
        var evObj = document.createEvent("Events");
        evObj.initEvent(etype, true, false);
        el.dispatchEvent(evObj);
    }
}

/** What walks, wherever its letters are on the keyboard. */
const WALKS = /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/;

export default function D_Menu({
    exhibit,
    destination,
    enterVR,
    play,
    hasBackPortal,
    isPlaying,
    worldState,
    isDisablePlay,
    isMobile,
    parentPage = null,
    settings,
    isInfoSectionVisible,
    toggleInfoSection,
    artwork,
}) {
    //
    const router = useRouter();

    const containerRef = useRef(null);

    const [entryBtn, setEntryBtn] = useState(false);

    // How to walk, as in a game, until the visitor has done it once in any
    // space. Everything else is in the menu's Controls.
    const [lesson, setLesson] = useState<MovementMode | null>(null);
    const [lessons] = useState(() => movementHints("spaces", null, setLesson));
    useEffect(() => lessons.show("walk"), [lessons]);

    const [owner, setOwner] = useState<any>({});
    const [collaborators, setCollaborators] = useState(exhibit?.editors || []);

    const isLoaded =
        worldState.type === "SPACE_IDLE" || worldState.type === "SPACE_PLAYING";

    useEffect(() => {
        async function getUserInof() {
            const data = await getUser(
                exhibit?.owner || destination?.author?.id
            );

            if (data.success) {
                setOwner(data);
            }
        }

        getUserInof();
    }, [exhibit, destination]);

    useHotkey((e) => {
        if (isPlaying && WALKS.test(e.code)) lessons.show("walk", true);
    });

    /*
    useEffect(() => {
        async function getCollaborators() {
            const editors = await Promise.all(
                exhibit?.editors?.map((walletId) => getUser(walletId))
            );
            setCollaborators(editors);
        }

        getCollaborators();
    }, [exhibit?.editors]);
    */

    const { mode } = useMultiplayer();

    const { handleStartExhibitAnalytics, handleEndExhibitAnalytics } =
        useAnalytics({
            exhibit,
            hasBackPortal,
            settings,
            destination,
        });

    const playSpace = (isEnterVR = false, force = false, shouldPlay = true) => {
        if (shouldPlay) {
            if (isEnterVR) {
                enterVR();
            } else {
                handleStartExhibitAnalytics(mode);

                handleEndExhibitAnalytics(force, mode);

                play();
            }
        }

        try {
            const sound = document.querySelector("#app svg");

            if (sound) {
                eventFire(sound, "click");
            } else {
                console.log("PLAYING");
            }
        } catch (e) {
            console.error(e);
        }
    };

    const isPreviewEmbed = router.query.embedp != null;

    return (
        <>
            {lesson && isLoaded && !isPreviewEmbed && !artwork && (
                <MovementHint mode={lesson} />
            )}

            {!isPlaying && (
                <Container isMobile={isMobile} id="d-menu">
                    {!isPreviewEmbed && (
                        <Navigation
                            exhibit={exhibit}
                            isHidden={parentPage === "mint"}
                        />
                    )}

                    <EntryContainer ref={containerRef}>
                        <EntryBtn
                            isMobile={isMobile}
                            exhibit={exhibit}
                            playSpace={playSpace}
                            worldState={worldState}
                            containerRef={containerRef}
                            isDisablePlay={isDisablePlay}
                            entryBtn={entryBtn}
                            setEntryBtn={setEntryBtn}
                        />
                    </EntryContainer>
                </Container>
            )}
        </>
    );
}

const Container = styled.div<{
    isMobile: boolean;
}>`
    width: 100%;
    height: 100%;
    overflow: hidden;
    position: absolute;
    height: var(--100-vh);

    display: flex;
    flex-direction: column;

    cursor: url("/icons/cursor.svg"), auto;

    background: linear-gradient(
        180deg,
        rgba(0, 0, 0, 0.8) 0%,
        rgba(0, 0, 0, 0.24) 45.31%,
        rgba(255, 255, 255, 0) 100%
    );

    top: 0;

    ${({ isMobile }) =>
        isMobile &&
        css`
            height: -moz-available; /* WebKit-based browsers will ignore this. */
            height: -webkit-fill-available; /* Mozilla-based browsers will ignore this. */
            height: fill-available;
        `}
`;

const EntryContainer = styled.div`
    // height: calc(var(--100-vh) - 80px - 155px);
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1;

    position: relative;
`;
