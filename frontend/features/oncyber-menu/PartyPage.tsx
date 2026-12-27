import React, { useState } from "react";
import PersonPortrait from "@features/lobby/PersonPortrait";
import type { PartyLine, PartyPerson } from "@features/party/partyLine";
import InlineError from "@ui/components/InlineError";
import styled from "styled-components";
import { dockMetrics } from "@features/content-host/dockPanelStyles";
import { MenuAction, MenuSection, People, Words } from "./MenuParts";
import { usePartyInvite } from "./usePartyInvite";

/** How someone in the party is, in the order it matters. */
export function partyState(person: PartyPerson): string {
    return [
        person.leader ? "Leader" : "",
        person.away
            ? "Away"
            : person.playing
            ? "Playing"
            : person.ready
            ? "Ready"
            : "",
    ]
        .filter(Boolean)
        .join(" · ");
}

/**
 * Runs one thing at a time, and says beside it when it didn't work. What is
 * under way is `aria-disabled`, never `disabled`: that would drop the focus.
 */
function useAsk() {
    const [busy, setBusy] = useState("");
    const [failed, setFailed] = useState<{ what: string; again(): void }>();
    const ask = async (what: string, run: () => Promise<unknown>) => {
        if (busy) return;
        setBusy(what);
        setFailed(undefined);
        try {
            await run();
        } catch {
            setFailed({ what, again: () => void ask(what, run) });
        } finally {
            setBusy("");
        }
    };
    const error = (what: string, message: string) =>
        failed?.what === what && (
            <InlineError message={message} onRetry={failed.again} />
        );
    return { busy, ask, error };
}

/** People who asked the visitor along, and an answer for each. */
function InviteList({ line }: { line: PartyLine }) {
    const { busy, ask, error } = useAsk();
    if (!line.invites.length) return null;
    return (
        <MenuSection title="Invites">
            <People>
                {line.invites.map(({ id, from, partyName }) => (
                    <React.Fragment key={id}>
                        <li>
                            <PersonPortrait
                                name={from.name}
                                avatar={from.avatar}
                                size={dockMetrics.portrait}
                            />
                            <span className="who">
                                {from.name}
                                <small>{partyName || "Their party"}</small>
                            </span>
                            <button
                                type="button"
                                aria-label={`Join ${from.name}`}
                                aria-disabled={!!busy || undefined}
                                onClick={() =>
                                    void ask(id, () => line.answer(id, true))
                                }
                            >
                                Join
                            </button>
                            <button
                                type="button"
                                aria-label={`Not now, ${from.name}`}
                                aria-disabled={!!busy || undefined}
                                onClick={() =>
                                    void ask(id, () => line.answer(id, false))
                                }
                            >
                                Not now
                            </button>
                        </li>
                        {error(id, "Couldn’t answer that invite.")}
                    </React.Fragment>
                ))}
            </People>
        </MenuSection>
    );
}

/**
 * The party, inside the menu: who is in it, how they are, and what the
 * visitor can do in it. What a lobby server can't keep across games
 * (`lasting`) isn't offered. Pinned over the world it is only who is in it.
 */
export default function PartyPage({
    line,
    pinned,
    onFriends,
}: {
    line: PartyLine;
    pinned?: boolean;
    /** Opens the sidebar that brings people along. */
    onFriends?(): void;
}) {
    const { view, lasting, status } = line;
    const invite = usePartyInvite(line);
    const { busy, ask, error } = useAsk();
    if (!view)
        return (
            <>
                <Words>
                    Play together. Your party stays with you from game to game.
                </Words>
                <MenuAction
                    label="Start a party"
                    note={invite.state === "making" ? "One moment…" : ""}
                    aria-disabled={invite.state === "making" || undefined}
                    data-first=""
                    onClick={() => void invite.start()}
                />
                {invite.state === "failed" && (
                    <InlineError
                        message="Couldn’t start a party."
                        onRetry={() => void invite.start()}
                    />
                )}
                <InviteList line={line} />
            </>
        );
    const self = view.members.find((person) => person.self);
    return (
        <>
            {status !== "connected" && (
                <Words role="status">
                    {status === "offline"
                        ? "You’re offline. Your place is kept while you reconnect."
                        : "Connecting…"}
                </Words>
            )}
            <People aria-label="In your party">
                {view.members.map((person) => (
                    <li key={person.id} data-away={person.away || undefined}>
                        <PersonPortrait
                            name={person.name}
                            avatar={person.avatar}
                            size={dockMetrics.portrait}
                        />
                        <span className="who">
                            {person.name}
                            {person.self && <small>You</small>}
                        </span>
                        <small>{partyState(person)}</small>
                        {!pinned &&
                            lasting &&
                            view.leader &&
                            !person.self &&
                            !person.away && (
                                <button
                                    type="button"
                                    aria-label={`Make ${person.name} the leader`}
                                    aria-disabled={!!busy || undefined}
                                    onClick={() =>
                                        void ask("leader", () =>
                                            line.makeLeader(person.id)
                                        )
                                    }
                                >
                                    Make leader
                                </button>
                            )}
                    </li>
                ))}
            </People>
            {error("leader", "Couldn’t hand over the party.")}
            {!pinned && (
                <Actions>
                    {onFriends && (
                        <MenuAction
                            label="Invite friends"
                            leads
                            data-first=""
                            onClick={onFriends}
                        />
                    )}
                    {lasting && self && (
                        <>
                            <MenuAction
                                label="Ready"
                                role="switch"
                                aria-checked={self.ready}
                                keys={{ keyboard: "R", pad: "button-y" }}
                                aria-disabled={busy === "ready" || undefined}
                                onClick={() =>
                                    void ask("ready", () =>
                                        line.setReady(!self.ready)
                                    )
                                }
                            />
                            {error("ready", "Couldn’t tell your party.")}
                        </>
                    )}
                    <MenuAction
                        label="Leave party"
                        tone="quiet"
                        aria-disabled={busy === "leave" || undefined}
                        onClick={() => void ask("leave", () => line.leave())}
                    />
                    {error("leave", "Couldn’t leave the party.")}
                </Actions>
            )}
        </>
    );
}

const Actions = styled.div`
    margin-top: 10px;
    padding-top: 10px;
`;
