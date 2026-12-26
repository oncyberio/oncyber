import type { PartyLine } from "@features/party/partyLine";

/**
 * Where a visitor stands who opened a friend's link (`/?party=<code>`): Home
 * joins the party for them, and asks first when that leaves another one.
 */
export type JoinLink =
    /** No link, or done with it. */
    | { step: "none" }
    /** The lobby hasn't said yet whether this visitor is in a party. */
    | { step: "waiting"; code: string }
    /** They are in another party with friends. */
    | { step: "asking"; code: string; party: string }
    | { step: "joining"; code: string }
    /** In. Says who with, for a moment. */
    | { step: "joined"; code: string; party: string }
    /** Without a message there are no parties here to join. */
    | { step: "failed"; code: string; message?: string };

export type JoinLinkEvent =
    | { type: "open"; code: string }
    /** Something changed on the line to the party. */
    | { type: "line"; line: Line }
    /** The lobby takes too long to say anything. */
    | { type: "late"; line: Line }
    /** Join party, or Try again. */
    | { type: "join" }
    | { type: "answered"; line: Line; error?: string }
    /** Not now, Close, or read long enough. */
    | { type: "close" };

type Line = Pick<PartyLine, "view" | "status" | "supported"> | null;

const none: JoinLink = { step: "none" };

export function joinLink(state: JoinLink, event: JoinLinkEvent): JoinLink {
    if (event.type === "open")
        return state.step !== "none" && state.code === event.code
            ? state
            : { step: "waiting", code: event.code };
    if (state.step === "none") return state;
    if (event.type === "close") return none;
    const { code } = state;
    const waiting: JoinLink = { step: "waiting", code };
    const joining: JoinLink = { step: "joining", code };
    switch (state.step) {
        case "waiting": {
            if (event.type !== "line" && event.type !== "late") return state;
            const { line } = event;
            if (line && !line.supported) return { step: "failed", code };
            if (event.type === "late")
                // It may still open a connection by itself to join.
                return line ? joining : { step: "failed", code };
            if (line?.status !== "connected") return state;
            const { view } = line;
            // Their own link, or one they had followed before.
            if (view?.joinCode === code) return none;
            return view?.members.length > 1
                ? { step: "asking", code, party: view.name }
                : joining;
        }
        case "asking":
            if (event.type === "join") return joining;
            return event.type === "line" && event.line?.view?.joinCode === code
                ? none
                : state;
        case "joining":
            if (event.type !== "answered") return state;
            if (event.error)
                return { step: "failed", code, message: event.error };
            return {
                step: "joined",
                code,
                party: event.line?.view?.name ?? "",
            };
        case "joined":
            // The party's name can follow the answer.
            return event.type === "line" &&
                event.line?.view &&
                event.line.view.name !== state.party
                ? { ...state, party: event.line.view.name }
                : state;
        case "failed":
            return event.type === "join" ? waiting : state;
    }
}
