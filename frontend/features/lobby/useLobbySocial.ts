import { guestId, guestName } from "@utils/guestIdentity";
import {
    LobbyFlash,
    readLobbyFlash,
} from "../../../multiplayer/protocol/lobby-flash.js";
import type {
    LobbyGroupAction,
    LobbyGroupLocation,
} from "../../../multiplayer/protocol/lobby-groups";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TravelDestination } from "@features/social/travelAll";
import { partyStore } from "@features/party/partyStore";
import { randomLobbySpawn } from "./lobbySpawn";
import {
    initialLobbySnapshot,
    LobbyConnection,
    LobbyIdentity,
    LobbyPose,
    LobbyAvatar,
    LobbyAdminAction,
    NativeSocialSpace,
} from "./LobbyConnection";

export type {
    LobbyIdentity,
    LobbyMessage,
    LobbyPlayer,
    LobbyPose,
    LobbyAvatar,
    LobbyAdminAction,
    LobbyStage,
} from "./LobbyConnection";

const EMPTY_PLAYERS = [];
// A guest's id is the page's own (utils/guestIdentity): the same one a
// space joins its room with, so a guest keeps their name on the way.
const getGuestId = guestId;

/** The name other people see for you: your username, or a guest name. */
export function lobbyDisplayName(userId?: string, username?: string) {
    return username || guestName(userId || getGuestId());
}

export default function useLobbySocial({
    enabled,
    present = true,
    location,
    identity = {},
    endpointConfig,
    nativeSpace,
}: {
    enabled: boolean;
    /** Keep the control socket while suppressing lobby presence inside a destination. */
    present?: boolean;
    location?: LobbyGroupLocation;
    identity?: LobbyIdentity;
    /** Deployment-owned configuration; never pass arbitrary user-entered URLs. */
    endpointConfig?: string;
    /** Explicit native destination scope; does not join the main lobby transport. */
    nativeSpace?: NativeSocialSpace;
}) {
    const { userId, username, avatar, token, vrmUrl, scale } = identity;
    // Reset private messages synchronously when changing accounts without
    // re-mounting the lobby canvas or a destination iframe.
    const [owner, setOwner] = useState(userId);
    const [snapshot, setSnapshot] = useState(initialLobbySnapshot);
    if (owner !== userId) {
        setOwner(userId);
        setSnapshot(initialLobbySnapshot());
    }
    const [attempt, setAttempt] = useState(0);
    const connection = useRef<LobbyConnection>(null);
    const spawn = useRef<LobbyPose>(null);
    spawn.current ||= randomLobbySpawn();
    const pose = useRef<LobbyPose>(spawn.current);
    const locationRef = useRef(location);
    const locationKey = JSON.stringify(location);
    const presentRef = useRef(present);

    const flashRef = useRef<LobbyFlash | null>(null);
    const avatarRef = useRef<LobbyAvatar>({ vrmUrl: vrmUrl || "", scale });
    // Only an unmount hands the connection to the party. A retry or an
    // identity change on this page deliberately replaces it.
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        if (!enabled) {
            flashRef.current = null;
            return;
        }
        let active = true;
        const id = userId || getGuestId();
        // The page's one connection to the lobby is also its party's. A
        // connection of its own to another place has nothing to do with it.
        const party = nativeSpace || endpointConfig ? null : partyStore();
        const resumed = party?.resume(id, setSnapshot);
        const client =
            resumed ??
            new LobbyConnection(
                {
                    userId: id,
                    username: lobbyDisplayName(id, username),
                    avatar,
                    token,
                    ...avatarRef.current,
                },
                (next) => {
                    if (party) party.receive(client, next);
                    else if (active) setSnapshot(next);
                },
                { endpointConfig, nativeSpace, seat: party?.claim(id) }
            );
        if (!resumed) party?.hold(client, setSnapshot);
        connection.current = client;
        if (locationRef.current)
            client.setLobbyPresence?.(presentRef.current, locationRef.current);
        else client.setLobbyPresence?.(presentRef.current);
        client.updatePosition(pose.current);
        client.setFlash?.(
            presentRef.current &&
                (!locationRef.current || locationRef.current.state === "lobby")
                ? flashRef.current
                : null
        );
        setSnapshot(client.snapshot);
        if (!resumed) void client.connect();
        return () => {
            active = false;
            if (connection.current !== client) return;
            connection.current = null;
            if (!mounted.current && party?.handOff(client)) return;
            party?.release(client);
            void client.close();
        };
    }, [
        enabled,
        userId,
        username,
        avatar,
        token,
        attempt,
        endpointConfig,
        nativeSpace,
    ]);

    const setGroupPreview = useCallback(
        (groupId: string, cardId: string | null) =>
            connection.current?.setGroupPreview(groupId, cardId),
        []
    );
    const groupAction = useCallback(
        (command: Omit<LobbyGroupAction, "requestId">) => {
            const client = connection.current;
            if (command.action === "leave")
                partyStore().leaving(command.groupId);
            return client
                ? client.groupAction(command)
                : Promise.reject(new Error("Reconnect to use parties."));
        },
        []
    );
    const setFlash = useCallback((value: LobbyFlash | null) => {
        const next = value === null ? null : readLobbyFlash(value);
        if (value !== null && (!next || !presentRef.current)) return false;
        flashRef.current = next;
        return connection.current?.setFlash(next) || false;
    }, []);
    const setLobbyPresence = useCallback(
        (value: boolean, next?: LobbyGroupLocation) => {
            presentRef.current = value;
            locationRef.current = next;
            if (!value || (next && next.state !== "lobby"))
                flashRef.current = null;
            if (next) connection.current?.setLobbyPresence?.(value, next);
            else connection.current?.setLobbyPresence?.(value);
        },
        []
    );
    // A connection handed to the lobby can also change presence as the
    // visitor travels. Keep it across snapshots until the props change.
    useEffect(() => {
        setLobbyPresence(present, location);
    }, [present, locationKey, setLobbyPresence]);
    const updateAvatar = useCallback((next: LobbyAvatar) => {
        avatarRef.current = next;
        connection.current?.updateAvatar(next);
    }, []);
    useEffect(() => {
        updateAvatar({ vrmUrl: vrmUrl || "", scale });
    }, [vrmUrl, scale, updateAvatar]);

    const advanceMovement = useCallback((dt, input) => {
        if (input.forward || input.strafe || input.jump)
            flashRef.current = null;
        return connection.current?.advanceMovement(dt, input) || null;
    }, []);
    const updatePosition = useCallback((next: LobbyPose) => {
        if (
            next.moving ||
            next.floor === false ||
            Math.hypot(
                next.x - pose.current.x,
                next.y - pose.current.y,
                next.z - pose.current.z
            ) > 0.01
        )
            flashRef.current = null;
        pose.current = next;
        connection.current?.updatePosition(next);
    }, []);
    const sendMessage = useCallback(
        (text: string, recipientId?: string) =>
            connection.current?.sendMessage(text, recipientId) || false,
        []
    );
    const toggleVoice = useCallback(async () => {
        await connection.current?.toggleVoice();
    }, []);
    const listen = useCallback(async () => {
        await connection.current?.listen();
    }, []);
    const adminAction = useCallback(
        (action: LobbyAdminAction, sessionId: string) =>
            connection.current?.adminAction(action, sessionId) ||
            Promise.resolve("You’re offline."),
        []
    );
    const requestVoice = useCallback(
        (cancel?: boolean) => connection.current?.requestVoice(cancel),
        []
    );
    const leaveStage = useCallback(() => connection.current?.leaveStage(), []);
    const teleportTo = useCallback(
        (sessionId: string, summoned?: boolean) =>
            connection.current?.teleportTo(sessionId, summoned),
        []
    );
    const dismissSummon = useCallback(
        () => connection.current?.dismissSummon(),
        []
    );
    const summonAll = useCallback(() => connection.current?.summonAll(), []);
    const dismissTravelAll = useCallback(
        () => connection.current?.dismissTravelAll(),
        []
    );
    const travelAll = useCallback(
        (destination: TravelDestination) =>
            connection.current?.travelAll(destination) ?? false,
        []
    );
    const leave = useCallback(async () => {
        flashRef.current = null;
        const client = connection.current;
        connection.current = null;
        if (client) partyStore().release(client);
        await client?.close();
    }, []);
    const sampleParticipants = useCallback(
        (now?: number) =>
            connection.current?.sampleParticipants(now) || EMPTY_PLAYERS,
        []
    );
    const consumeCorrection = useCallback(() => {
        const correction = connection.current?.consumeCorrection() || null;
        if (correction) pose.current = connection.current.getPredictedPose();
        return correction;
    }, []);
    // A renderer may mount after the welcome/ack already changed prediction.
    // Take the reconciled pose and drain that delta atomically to avoid applying
    // it a second time against the new scene's origin.
    const initializePose = useCallback(() => {
        const client = connection.current;
        if (client) {
            client.consumeCorrection();
            pose.current = client.getPredictedPose();
        }
        return { ...pose.current };
    }, []);
    const getPredictedPose = useCallback(
        () => connection.current?.getPredictedPose() || pose.current,
        []
    );
    const getNetworkDiagnostics = useCallback(
        () => connection.current?.getNetworkDiagnostics() || null,
        []
    );
    const retry = useCallback(() => setAttempt((value) => value + 1), []);

    return {
        ...snapshot,
        sampleParticipants,
        consumeCorrection,
        getPredictedPose,
        initializePose,
        advanceMovement,
        getNetworkDiagnostics,
        updatePosition,
        updateAvatar,
        sendMessage,
        groupAction,
        setGroupPreview,
        setLobbyPresence,
        setFlash,
        toggleVoice,
        listen,
        adminAction,
        requestVoice,
        leaveStage,
        teleportTo,
        dismissSummon,
        summonAll,
        dismissTravelAll,
        sendTravelAll: travelAll,
        leave,
        retry,
    };
}
