import { useEffect, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import type { PartyMember } from "./PartyFigures";
import type { SocialConnection } from "./SocialSession";

export type Party = SocialConnection["groups"][number];
type Command = Parameters<SocialConnection["groupAction"]>[0];

/** The server's own limit (multiplayer/src/world/groups.ts). */
export const PARTY_SIZE = 8;
const NAME_LENGTH = 40;
/** An invitation lapses after this long. It can then be sent again. */
const INVITE_MS = 120_000;

/** Where a friend joins a party, or meets you in the lobby without one. */
export function inviteLink(joinCode?: string) {
    const link = new URL("/", window.location.origin);
    link.searchParams.set("lobby", "1");
    if (joinCode) link.searchParams.set("group", joinCode);
    return link.href;
}

/**
 * The party Home shows, and what the visitor can do with it. `asking` and
 * `failure` name the control that was used, so each can say what happened
 * beside itself.
 */
export function useParty(social: SocialConnection) {
    const { t } = useCyberTranslation();
    const { groups, players, sessionId, groupAction } = social;
    const [selected, select] = useState<string>();
    const [asking, setAsking] = useState<readonly string[]>([]);
    const [failure, setFailure] = useState<{ at: string; message: string }>();
    const [invited, setInvited] = useState<Record<string, number>>({});
    const current =
        groups.find(({ id }) => id === selected) ??
        groups.find(({ members }) => members.length > 1) ??
        groups[0];
    // Only its host adds people from the lobby. Everyone can pass on the link.
    const own = !!current && current.ownerId === sessionId;
    const full = current?.members.length >= PARTY_SIZE;
    // The server answers before it sends the new party's first snapshot.
    const started = useRef<string>();
    if (current) started.current = own ? current.id : undefined;
    const waiting = useRef(new Set<string>());
    const queue = useRef<Promise<unknown>>(Promise.resolve());

    useEffect(() => {
        const next = Math.min(...Object.values(invited));
        if (!Number.isFinite(next)) return;
        const timer = setTimeout(
            () =>
                setInvited((old) =>
                    Object.fromEntries(
                        Object.entries(old).filter(([, at]) => at > Date.now())
                    )
                ),
            Math.max(0, next - Date.now()) + 50
        );
        return () => clearTimeout(timer);
    }, [invited]);

    /** One request after another, so the second of two quick invitations
     * joins the party that the first one starts. */
    async function ask(at: string, command: () => Command) {
        if (waiting.current.has(at)) return;
        waiting.current.add(at);
        setAsking([...waiting.current]);
        setFailure(undefined);
        const turn = queue.current.then(() => groupAction(command()));
        queue.current = turn.catch(() => {});
        try {
            return await turn;
        } catch (error) {
            setFailure({
                at,
                message: lobbyErrorMessage(
                    error,
                    t("Couldn’t update the party. Try again.")
                ),
            });
        } finally {
            waiting.current.delete(at);
            setAsking([...waiting.current]);
        }
    }
    function create(memberIds: string[]): Command {
        const name = players.find(({ id }) => id === sessionId)?.name;
        return {
            action: "create",
            name: (name
                ? t("{name}’s party", { name: name.slice(0, 28) })
                : t("My party")
            ).slice(0, NAME_LENGTH),
            memberIds,
        };
    }
    function show(id: string | undefined) {
        if (id) {
            started.current = id;
            select(id);
        }
        return id;
    }
    async function start(at: string) {
        return show((await ask(at, () => create([])))?.groupId);
    }
    /** Asks someone in the lobby. Without a party yet, this starts one. */
    async function invite(id: string) {
        const sent = await ask(id, () =>
            started.current
                ? { action: "invite", groupId: started.current, inviteeId: id }
                : create([id])
        );
        if (!sent) return false;
        if (!started.current) show(sent.groupId);
        setInvited((old) => ({ ...old, [id]: Date.now() + INVITE_MS }));
        return true;
    }
    async function respond(invitationId: string, accepted: boolean) {
        const answer = await ask(invitationId, () => ({
            action: "respond-invite",
            invitationId,
            accepted,
        }));
        if (accepted) show(answer?.groupId);
    }
    async function leave() {
        const { id } = current;
        if (!(await ask("leave", () => ({ action: "leave", groupId: id }))))
            return;
        started.current = undefined;
        setInvited({});
    }
    return {
        current,
        own,
        full,
        canInvite: social.groupsSupported && (!current || (own && !full)),
        select,
        asking,
        failure,
        invited,
        ask,
        start,
        invite,
        respond,
        leave,
    };
}
export type PartyTools = ReturnType<typeof useParty>;

/** The party's friends beside the visitor's avatar. Only a membership
 * snapshot can put someone there. */
export function usePartyRoster(
    { sessionId, players, status }: SocialConnection,
    party: Party | undefined,
    publish?: (members: readonly PartyMember[]) => void
) {
    const previous = useRef<readonly PartyMember[]>([]);
    useIsoLayoutEffect(() => {
        if (!publish) return;
        const next: PartyMember[] = [];
        if (
            status === "connected" &&
            sessionId &&
            party?.members.some((member) => member.id === sessionId)
        ) {
            for (const { id, name, vrmUrl, avatar } of party.members) {
                if (id === sessionId) continue;
                const player = players.find((player) => player.id === id);
                if (player?.isLocal) continue;
                // Large party snapshots can omit avatar URLs.
                next.push({
                    id,
                    name,
                    avatar: avatar || player?.avatar,
                    vrmUrl: vrmUrl || player?.vrmUrl,
                });
            }
        }
        // Chat and movement also refresh snapshots. Keep the stage stable.
        if (
            previous.current.length === next.length &&
            previous.current.every(
                (member, i) =>
                    member.id === next[i].id &&
                    member.name === next[i].name &&
                    member.avatar === next[i].avatar &&
                    member.vrmUrl === next[i].vrmUrl
            )
        )
            return;
        previous.current = next;
        publish(next);
    }, [party, sessionId, players, status, publish]);
    useIsoLayoutEffect(
        () => () => {
            if (previous.current.length) {
                previous.current = [];
                publish?.([]);
            }
        },
        [publish]
    );
}
