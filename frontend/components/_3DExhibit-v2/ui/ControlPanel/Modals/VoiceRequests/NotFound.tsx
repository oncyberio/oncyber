import React from "react";
import { ExperienceIcon } from "@features/content-host/ExperienceShell";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import {
    UtilityStack,
    UtilityButton,
} from "@features/content-host/NativeVisitorPanel";
import { usePanel } from "../../context/PanelProvider";
import { useCyberTranslation } from "@components/context/I18nContext";

export default function NotFound() {
    const { setCurrentTab, clickRef } = usePanel();
    const { t } = useCyberTranslation();
    return (
        <EmptyQueue ref={clickRef}>
            <ExperienceIcon name="mic" size={26} />
            <h3>{t`NO_VOICE_REQUEST_TITLE`}</h3>
            <p role="status">{t`NO_VOICE_REQUEST_DESCRIPTION`}</p>
            <UtilityButton
                $primary
                type="button"
                onClick={() => setCurrentTab("")}
            >{t`CLOSE`}</UtilityButton>
        </EmptyQueue>
    );
}

const EmptyQueue = styled(UtilityStack)`
    align-items: center;
    padding-top: 16px;
    text-align: center;
    gap: 8px;
    .experience-icon {
        opacity: 0.75;
        margin-bottom: 6px;
    }
    h3 {
        font-size: 18px;
    }
    p {
        max-width: 30ch;
        font-size: 14px;
    }
    button {
        margin-top: 14px;
        width: 100%;
        font-size: ${base.font.size.body}px;
    }
`;
