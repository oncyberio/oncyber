import React from "react";
import PersonPortrait from "@features/lobby/PersonPortrait";
import type { PartyLine } from "@features/party/partyLine";
import { dockMetrics } from "@features/content-host/dockPanelStyles";
import InlineError from "@ui/components/InlineError";
import type { MenuPlace } from "./menuPlace";
import { MenuAction, MenuSection, People, Words } from "./MenuParts";
import { InviteList, InviteRow } from "./PartyPage";
import { useFriends } from "./useFriends";
import { usePartyInvite } from "./usePartyInvite";

/** Names shown before the rest are a number. */
export const PEOPLE_SHOWN = 6;

/**
 * Who the visitor can play with: the people who asked them along, a link
 * that brings anyone, their friends, and who else is in this place. The
 * menu holds no list of its own; each comes from where it is kept.
 */
export default function FriendsPage({
    line,
    place,
    onJoined,
    onManage,
    onPeople,
}: {
    /** Null where this site or this page has no parties. */
    line: PartyLine | null;
    place: MenuPlace | null;
    /** An invite was taken: they are in a party now. */
    onJoined(): void;
    /** Friend codes, requests and privacy: the account's own panel. */
    onManage(): void;
    /** Leads to the place's own People panel. */
    onPeople(): void;
}) {
    const invite = usePartyInvite(line);
    const { friends, requests, state, load } = useFriends();
    const people = place?.people ?? [];
    const more = people.length - PEOPLE_SHOWN;
    return (
        <>
            {line && <InviteList line={line} onJoined={onJoined} />}
            {line && <InviteRow invite={invite} first={!line.invites.length} />}
            {state !== "none" && (
                <MenuSection title="Your friends">
                    {state === "loading" && (
                        <Words role="status">Loading your friends…</Words>
                    )}
                    {state === "signed-out" && (
                        <Words>Sign in to keep a list of friends.</Words>
                    )}
                    {state === "failed" && (
                        <InlineError
                            message="Couldn’t load your friends."
                            onRetry={load}
                        />
                    )}
                    {state === "ready" && !friends.length && (
                        <Words>
                            No friends yet. Add someone with their friend code.
                        </Words>
                    )}
                    {state === "ready" && !!friends.length && (
                        <People>
                            {friends.map(({ uid, name, online }) => (
                                <li key={uid} data-away={!online || undefined}>
                                    <span className="who">{name}</span>
                                    <small>
                                        {online ? "Online" : "Offline"}
                                    </small>
                                </li>
                            ))}
                        </People>
                    )}
                    {state === "ready" && (
                        <MenuAction
                            label="Add and manage friends"
                            tone="quiet"
                            note={
                                requests
                                    ? `${requests} ${
                                          requests === 1
                                              ? "request"
                                              : "requests"
                                      }`
                                    : ""
                            }
                            leads
                            onClick={onManage}
                        />
                    )}
                </MenuSection>
            )}
            {(people.length > 0 || place?.openPeople) && (
                <MenuSection title="Here now">
                    {people.length > 0 && (
                        <People>
                            {people
                                .slice(0, PEOPLE_SHOWN)
                                .map(({ id, name, avatar }) => (
                                    <li key={id}>
                                        <PersonPortrait
                                            name={name}
                                            avatar={avatar}
                                            size={dockMetrics.portrait}
                                        />
                                        <span className="who">{name}</span>
                                    </li>
                                ))}
                        </People>
                    )}
                    {place?.openPeople ? (
                        <MenuAction
                            label="Everyone here"
                            tone="quiet"
                            note={more > 0 ? `${more} more` : ""}
                            leads
                            onClick={onPeople}
                        />
                    ) : (
                        more > 0 && <Words>And {more} more.</Words>
                    )}
                </MenuSection>
            )}
            {!line && !people.length && !place?.openPeople && (
                <Words>Nobody else is here right now.</Words>
            )}
        </>
    );
}
