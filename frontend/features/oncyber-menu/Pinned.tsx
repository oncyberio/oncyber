import React, { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import TakeOff from "@features/content-host/TakeOff";
import { nativeChatBottom } from "@features/content-host/experienceChrome";
import { openOncyberMenu } from "@features/controller/controllerStore";
import { usePartyLine } from "@features/party/partyLine";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { setPeopleSlot } from "./crowd";
import { backToWorld, usePins, type MenuPlace } from "./menuPlace";
import type { PanelPart } from "./onScreen";
import { canSet } from "./startActions";
import StartCorner from "./StartCorner";

// Only for who pins them: most places have nothing here but the corner.
const PartyPage = dynamic(() => import("./PartyPage"), { ssr: false });
const SettingsPage = dynamic(() => import("./SettingsPage"), { ssr: false });

const nowhere = () => {};

/**
 * Down the right side of a world: the visitor's own corner, the people
 * here, and the menu's panels that are pinned (./Pin),
 * each in its short form. It lies on the world without a box, never takes
 * the keyboard and never stops the game. A heading leads to its panel in the
 * menu, and the small cross takes a part off again.
 */
export default function Pinned({
    place,
    ready = true,
}: {
    place: MenuPlace;
    /** The world is in. Until then only the visitor is there. */
    ready?: boolean;
}) {
    const { t } = useCyberTranslation();
    const pin = usePins(place);
    const line = usePartyLine();
    const people = useRef<HTMLDivElement>(null);
    useEffect(() => {
        setPeopleSlot(people.current);
        return () => setPeopleSlot(null);
    }, []);
    const part = (id: PanelPart, title: string, page: React.ReactNode) => (
        <section
            data-part={id}
            data-pinned={id}
            aria-label={t(title)}
            data-game-overlay={id}
            data-game-overlay-edge="right"
        >
            <h2>
                <button
                    type="button"
                    title={t("Open in the menu")}
                    onClick={(event) => {
                        event.stopPropagation();
                        openOncyberMenu(id);
                    }}
                >
                    {t(title)}
                </button>
            </h2>
            <div className="rows">{page}</div>
            <TakeOff
                label={t("Take it off the screen")}
                onClick={pin(id).turn}
            />
        </section>
    );
    const on = (id: PanelPart) => ready && pin(id).on;
    return (
        <Column
            data-on-screen=""
            // Its rows are for a mouse and a finger: nothing here fills
            // white, and no key pressed for the world presses it again.
            data-touch=""
            onClick={(event) => {
                if ((event.target as Element).closest("[data-pinned]"))
                    backToWorld(place);
            }}
            // The world under it never hears a press or a scroll meant here.
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
        >
            <div
                className="corner"
                data-game-overlay="account"
                data-game-overlay-edge="top"
            >
                <StartCorner
                    over={place}
                    details={place.game && pin("account").on}
                />
            </div>
            <div className="people" ref={people} hidden={!ready} />
            {on("party") &&
                line?.view &&
                part("party", "Party", <PartyPage line={line} pinned />)}
            <div className="foot">
                {on("settings") &&
                    canSet(place) &&
                    part(
                        "settings",
                        "Settings",
                        <SettingsPage place={place} pinned onLeave={nowhere} />
                    )}
            </div>
        </Column>
    );
}

const { list } = start;

const Column = styled.div`
    --row: ${list.tool}px;
    --top: max(${start.button.top}px, env(safe-area-inset-top));
    --right: max(${start.button.left}px, env(safe-area-inset-right));
    position: absolute;
    z-index: 5;
    top: var(--top);
    right: var(--right);
    bottom: ${nativeChatBottom};
    display: flex;
    flex-direction: column;
    gap: ${list.gap}px;
    width: ${list.width}px;
    color: ${base.color.white};
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.2
        var(--oc-font);
    text-align: left;
    text-shadow: ${lobby.header.textShadow};
    pointer-events: none;
    &,
    * {
        box-sizing: border-box;
    }
    .corner {
        position: relative;
        flex: none;
        width: max-content;
        max-width: 60vw;
        margin-left: auto;
        pointer-events: auto;
        /* From the corner of the screen itself. */
        &::before {
            content: "";
            position: absolute;
            z-index: -1;
            top: calc(-1 * var(--top));
            right: calc(-1 * var(--right));
            width: 230px;
            height: 160px;
            background: ${start.shade.account};
            pointer-events: none;
        }
    }
    .people:empty {
        display: none;
    }
    .foot {
        display: flex;
        flex-direction: column;
        gap: ${list.gap}px;
        min-height: 0;
        margin-top: auto;
        &:empty {
            display: none;
        }
    }
    [data-pinned] {
        position: relative;
        display: flex;
        flex-direction: column;
        min-height: ${3 * list.row}px;
        pointer-events: auto;
        /* Dark enough to read on any world, with no edge to be seen. */
        &::before {
            content: "";
            position: absolute;
            z-index: -1;
            inset: -34px -44px -34px -64px;
            background: ${start.shade.list};
            pointer-events: none;
        }
    }
    h2 {
        flex: none;
        margin: 0 0 4px;
        font: inherit;
        button {
            margin: 0 0 0 -8px;
            padding: 6px 8px;
            border: 0;
            border-radius: ${base.radius.inset}px;
            background: none;
            color: inherit;
            font: ${base.font.weight.medium} 16px / 1.2 var(--oc-font);
            text-shadow: inherit;
            cursor: pointer;
            &:hover {
                background: ${base.color.line.subtle};
            }
        }
    }
    .rows {
        min-height: 0;
        margin: 0 -${start.panel.reach}px;
        overflow: hidden auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
        h3 {
            color: ${landing.console.secondary};
        }
    }
    button:focus-visible {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: -${base.focus.width}px;
    }
    /* The page's own account is back in this corner during a payment. */
    [data-wallet-activity] > &,
    [data-checkout] > & {
        top: ${lobby.header.experienceHeight}px;
        .corner {
            display: none;
        }
    }
    @media (max-width: 680px) {
        --top: max(${start.button.phoneTop}px, env(safe-area-inset-top));
        --right: max(${start.button.phoneLeft}px, env(safe-area-inset-right));
        /* Thumbs, sticks and the chat have the lower half. */
        bottom: 46dvh;
        width: ${list.phoneWidth}px;
        gap: ${list.gap / 2}px;
        .foot {
            margin-top: 0;
        }
    }
`;
