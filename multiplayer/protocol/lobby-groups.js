"use strict";
Object.defineProperty(exports, "__esModule", { value: true });

/** Every status a group trip reports, in the order a trip moves through them. */
const LOBBY_TRAVEL_STATUSES = Object.freeze(["inviting", "preparing", "gathering", "travelling", "complete", "cancelled"]);
/** A finished trip stays on its group as a record; only a live trip can still change. */
const LOBBY_TRAVEL_TERMINAL_STATUSES = Object.freeze(["complete", "cancelled"]);

/** Previews name an existing catalog entry. No media or destination is supplied by a peer. */
function isLobbyPreviewCardId(value) {
    return typeof value === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(value);
}
function readLobbyGroupPreview(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const { groupId, cardId } = value;
    if (typeof groupId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(groupId)) return null;
    return cardId === null || isLobbyPreviewCardId(cardId) ? { groupId, cardId } : null;
}

function isLobbyTravelStatus(value) {
    return LOBBY_TRAVEL_STATUSES.includes(value);
}
function isLobbyTravelTerminal(status) {
    return LOBBY_TRAVEL_TERMINAL_STATUSES.includes(status);
}
/** True while a trip can still be answered, prepared, launched or cancelled. */
function isLobbyTravelLive(status) {
    return !isLobbyTravelTerminal(status);
}

exports.LOBBY_TRAVEL_STATUSES = LOBBY_TRAVEL_STATUSES;
exports.LOBBY_TRAVEL_TERMINAL_STATUSES = LOBBY_TRAVEL_TERMINAL_STATUSES;
exports.isLobbyPreviewCardId = isLobbyPreviewCardId;
exports.readLobbyGroupPreview = readLobbyGroupPreview;
exports.isLobbyTravelStatus = isLobbyTravelStatus;
exports.isLobbyTravelTerminal = isLobbyTravelTerminal;
exports.isLobbyTravelLive = isLobbyTravelLive;
