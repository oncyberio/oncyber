import React from "react";
import styled from "styled-components";

const Label = styled.span`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    img {
        flex-shrink: 0;
    }
`;

/** What a Google button says, with Google's mark beside it. */
export function GoogleLabel({ children }: { children: React.ReactNode }) {
    return (
        <Label>
            <img src="/icons/google.svg" alt="" width="18" height="18" />
            {children}
        </Label>
    );
}
