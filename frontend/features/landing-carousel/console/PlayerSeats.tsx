import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import GameActivity from "@features/games/discovery/GameActivityView";
import type { GameActivity as Activity } from "@features/games/discovery/gameActivity";
import type { GamePlay } from "@features/games/discovery/gamePlay";
import { playWith } from "@features/games/discovery/playWith";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import Icon from "../components/Icon";
import { portraitStage } from "./display";
import { smallPhone } from "./partyStage";

/** Someone who would play: the visitor first, then whoever is with them. */
export interface SeatedPerson {
    id: string;
    name: string;
    portrait?: string;
}

const ui = landingTokens.console;
/** A phone on its side. */
const sideways = "(max-height: 510px) and (min-width: 540px)";

/**
 * The seats of a game, under its title: the visitor's face in the first one,
 * their friends' in the next, and a + in every one that is free. It says at a
 * glance whether a game is for one or for more, and a press opens the Party
 * page. A game for one has one seat and nothing to press.
 */
export default function PlayerSeats({
    play,
    people,
    activity,
    invite,
}: {
    play: GamePlay;
    people: readonly SeatedPerson[];
    /** Who is in the game now, said beside what it takes. */
    activity?: Activity | null;
    /** Opens the way to bring someone. */
    invite?: () => void;
}) {
    const { t } = useCyberTranslation();
    const { seats, how, many } = playWith(play, people.length);
    const taken = people.slice(0, seats);
    const free = seats - taken.length;
    const says = [how, many].map(({ text, values }) => t(text, values));
    const content = (
        <>
            <span className="faces" aria-hidden="true">
                {taken.map(({ id, name, portrait }) => (
                    <span className="seat" key={id}>
                        <PersonPortrait
                            name={name}
                            avatar={portrait}
                            size={64}
                        />
                    </span>
                ))}
                {Array.from({ length: free }, (_, index) => (
                    <span
                        className="seat"
                        data-free={index || "next"}
                        key={index}
                    >
                        <Icon name="plus" />
                    </span>
                ))}
            </span>
            <span className="says">
                <strong>{says[0]}</strong>
                <span className="many">{says[1]}</span>
                <GameActivity className="players" activity={activity} />
            </span>
        </>
    );
    return free && invite ? (
        <Seats
            as="button"
            type="button"
            className="plain"
            data-play-seats=""
            aria-haspopup="dialog"
            aria-label={[...says, t("Invite friends")].join(". ")}
            onClick={invite}
        >
            {content}
        </Seats>
    ) : (
        <Seats data-play-seats-full="">{content}</Seats>
    );
}

const Seats = styled.span`
    /* Stronger than the console's own buttons, whichever loads first. */
    &&& {
        display: inline-flex;
        align-items: center;
        /* It ends where the party stands (partyStage.ts). */
        max-width: calc(100% + 10px);
        gap: clamp(14px, 1.2vw, 26px);
        /* Room for the ring around the seats, without moving them. */
        padding: 5px;
        margin: -5px;
        border-radius: 99px;
        text-align: start;
        pointer-events: auto;
    }
    .faces {
        flex: 0 1 auto;
        min-width: 0;
        display: flex;
        gap: clamp(4px, 0.42vw, 9px);
    }
    /* Eight of them give way to the words beside them. */
    .seat {
        flex: 0 1 auto;
        width: clamp(36px, 2.8vw, 58px);
        min-width: 24px;
        aspect-ratio: 1;
        display: grid;
        place-items: center;
        border-radius: 50%;
        border: 2px solid ${base.color.white};
        overflow: hidden;
        > span {
            width: 100% !important;
            height: 100% !important;
        }
    }
    .seat[data-free] {
        border: 1.5px solid ${base.color.line.selected};
        background: color-mix(in srgb, ${stage.dark} 62%, transparent);
        color: ${ui.secondary};
        transition: background-color var(--oc-standard),
            border-color var(--oc-standard), color var(--oc-standard);
        svg {
            width: 44%;
            height: 44%;
        }
    }
    /* Where the next friend goes. */
    .seat[data-free="next"] {
        border-color: ${base.color.white};
        color: ${base.color.white};
    }
    &:is(button):is(:hover, :focus-visible) .seat[data-free="next"],
    [data-pad] &:focus .seat[data-free="next"] {
        background: ${base.color.white};
        color: ${base.color.paperInk};
    }
    .says {
        flex: none;
        display: grid;
        grid-template-columns: auto auto;
        justify-content: start;
        gap: 2px 1em;
        line-height: 1.2;
        /* It can stand on the brightest part of a game's picture. */
        text-shadow: 0 1px 2px ${ui.shade}, 0 1px 10px ${stage.dark};
    }
    strong {
        grid-column: 1 / -1;
        font-weight: ${base.font.weight.medium};
        font-size: 1.12em;
    }
    .says > span {
        color: ${ui.detail};
        font: inherit;
        font-size: 0.94em;
    }
    /* Words on a line of their own, so eight seats fit under them. */
    @media ${portraitStage}, ${sideways} {
        &&& {
            flex-direction: column-reverse;
            align-items: flex-start;
            gap: 1.2dvh;
            border-radius: 24px;
            font-size: clamp(13px, 3.5vw, 18px);
        }
        .faces {
            gap: 5px;
        }
        .seat {
            width: clamp(32px, 9.6vw, 44px);
        }
        .says {
            display: flex;
            align-items: baseline;
        }
        strong {
            font-size: 1em;
        }
    }
    @media ${smallPhone} {
        .seat {
            width: clamp(24px, 4.4dvh, 32px);
        }
    }
    @media ${sideways} {
        &&& {
            gap: 6px;
            font-size: 13px;
        }
        .seat {
            width: 30px;
        }
    }
`;
