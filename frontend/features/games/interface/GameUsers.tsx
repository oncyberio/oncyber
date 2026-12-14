import { lobbyTokens } from "@styles/tokens";
import { useState } from "react";
import styled from "styled-components";
import { ExperienceIcon } from "@features/content-host/ExperienceShell";
import type { GameRoomState } from "../room/gameRoom";

export type GameRoster = Pick<GameRoomState, "contacts" | "status"> & {
    self: GameRoomState["contacts"][number];
    talking: string[];
};

export function GameUsers({ self, contacts, status, talking }: GameRoster) {
    const [open, setOpen] = useState(false);
    const connected = status === "connected";
    return (
        <>
            <button
                type="button"
                aria-label="Users list"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                <ExperienceIcon name="users" size={20} />
                <span style={{ flex: 1 }}>Users list</span>
                {connected && <span>{contacts.length + 1}</span>}
                <ExperienceIcon
                    name={open ? "chevron-up" : "chevron-down"}
                    size={14}
                />
            </button>
            {open &&
                (connected ? (
                    <People aria-label="Users in this room">
                        {[self, ...contacts].map((person) => (
                            <li key={person.id}>
                                <div aria-hidden="true">
                                    {person.name.slice(0, 1).toUpperCase() ||
                                        "?"}
                                    {/^(https:\/\/|\/(?!\/))/i.test(
                                        person.avatar
                                    ) && (
                                        <img
                                            key={person.avatar}
                                            src={person.avatar}
                                            alt=""
                                            loading="lazy"
                                            referrerPolicy="no-referrer"
                                            onError={(event) => {
                                                event.currentTarget.hidden =
                                                    true;
                                            }}
                                        />
                                    )}
                                </div>
                                <bdi>{person.name || "Guest"}</bdi>
                                {person === self && <small>You</small>}
                                {talking.includes(person.id) && (
                                    <span role="img" aria-label="Speaking">
                                        <ExperienceIcon name="mic" size={15} />
                                    </span>
                                )}
                            </li>
                        ))}
                    </People>
                ) : (
                    <h3 role="status">
                        {status === "error"
                            ? "Room unavailable"
                            : "Connecting…"}
                    </h3>
                ))}
        </>
    );
}

const People = styled.ul`
    margin: 0;
    padding: 0 10px 6px;
    li {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 38px;
        font-size: 13px;
        color: ${lobbyTokens.color.controlInk};
    }
    bdi {
        flex: 1;
        overflow-wrap: anywhere;
    }
    small {
        color: ${lobbyTokens.color.meta};
    }
    li > div {
        position: relative;
        display: grid;
        place-items: center;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        overflow: hidden;
        background: ${lobbyTokens.nameTag.photoFill};
    }
    img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
`;
