import { useSyncExternalStore } from "react";
import styled from "styled-components";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { dockSurface } from "@features/content-host/dockPanelStyles";
import { padFamily } from "../../../games/runtime/src/pad";
import {
    declineAsked,
    joinAsked,
    localAvatar,
    localPlayers,
    noLocalPlayers,
    subscribeLocalPlayers,
    turnAvatar,
} from "./localPlayers";
import { PadGlyph } from "./PadGlyph";

/**
 * A second controller was picked up: is it someone else? Only that
 * controller answers it, so the visitor plays on (the mouse can too). It is
 * no dialog, or the visitor's own controller would step into it.
 */
export default function LocalPlayersCard() {
    const { asking, adding, note } = useSyncExternalStore(
        subscribeLocalPlayers,
        localPlayers,
        noLocalPlayers
    );
    if (asking) {
        const avatar = localAvatar(asking.avatar);
        const family = padFamily(asking.padId);
        return (
            <Place>
                <Card
                    role="group"
                    aria-label={`Player ${asking.slot}`}
                    data-local-player="asking"
                >
                    <div className="who">
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-label="Previous avatar"
                            onClick={() => turnAvatar(-1)}
                        >
                            <PadGlyph name="dpad-left" family={family} />
                        </button>
                        <img src={avatar.image} alt="" />
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-label="Next avatar"
                            onClick={() => turnAvatar(1)}
                        >
                            <PadGlyph name="dpad-right" family={family} />
                        </button>
                    </div>
                    <p role="status">
                        <b>Player {asking.slot}</b>
                        {avatar.name}
                    </p>
                    <div className="answers">
                        <button
                            type="button"
                            tabIndex={-1}
                            className="join"
                            onClick={joinAsked}
                        >
                            <PadGlyph name="menu-select" family={family} />
                            Join
                        </button>
                        <button
                            type="button"
                            tabIndex={-1}
                            onClick={declineAsked}
                        >
                            <PadGlyph name="menu-back" family={family} />
                            Still me
                        </button>
                    </div>
                </Card>
            </Place>
        );
    }
    const text = adding ? "Press any button on the other controller." : note;
    return text ? (
        <Place data-note="">
            <Note role="status" data-local-player="note">
                {text}
            </Note>
        </Place>
    ) : null;
}

const Place = styled.div`
    position: fixed;
    left: 0;
    right: 0;
    bottom: max(96px, calc(env(safe-area-inset-bottom) + 84px));
    z-index: 9990;
    display: grid;
    place-items: center;
    padding: 0 16px;
    pointer-events: none;
    /* Clear of the dock's panels, which open at the bottom. */
    &[data-note] {
        top: ${lobby.header.experienceHeight + 8}px;
        bottom: auto;
    }
`;
const Note = styled.p`
    ${dockSurface}
    margin: 0;
    padding: 12px 18px;
    font-size: 15px;
    line-height: 20px;
`;
const Card = styled.section`
    ${dockSurface}
    pointer-events: auto;
    width: min(300px, 100%);
    display: grid;
    gap: 12px;
    padding: 16px;
    text-align: center;
    button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        margin: 0;
        border: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
    }
    .who {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
        font-size: 24px;
    }
    .who button {
        min-width: 44px;
        min-height: 44px;
    }
    .who img {
        width: 104px;
        height: 104px;
        border-radius: ${landing.radius.card}px;
        object-fit: cover;
        background: ${base.color.line.subtle};
    }
    p {
        display: grid;
        margin: 0;
        color: ${lobby.color.secondary};
        font-size: ${base.font.size.sm}px;
        line-height: 20px;
    }
    b {
        color: ${landing.color.ink};
        font-size: 20px;
        line-height: 24px;
        font-weight: ${base.font.weight.medium};
    }
    .answers {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
    }
    .answers button {
        min-height: 44px;
        border: 1px solid ${landing.color.lineStrong};
        border-radius: ${base.radius.control}px;
        font-size: 15px;
    }
    .answers .join {
        background: ${landing.color.paper};
        border-color: ${landing.color.paper};
        color: ${landing.color.canvas};
        font-weight: ${base.font.weight.medium};
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 20px;
    }
    .who .pad-glyph {
        font-size: 24px;
    }
`;
