interface Metadata {
    lobbyGroupCohort?: string;
    spaceId: string;
    exhibitId: string;
}

interface JoinParams {
    lobbyGroupCohort?: string;
    label: string;
    username: string;
    avatar: string;
    userId: string;
    token: string;
    /** Game room session for avatar ownership, moderation and optional private commerce proofs. */
    proof?: string;
    /** Automatic retry only. A retry cannot displace an active visit. */
    reconnect?: boolean;
    currentSpace: string;
    position: { x: number; y: number; z: number };
    rotationY: number;
    VRM: string;
    /** World access proof for a password-gated world (identity/worldAccess.ts). */
    accessProof?: string;
    /** Party rooms: the page's private seat key (rooms/cyber/match/roster.ts). */
    matchKey?: string;
    /** This browser's key for the day, so its tabs count as one person (match/activity.ts). */
    browserKey?: string;
}
