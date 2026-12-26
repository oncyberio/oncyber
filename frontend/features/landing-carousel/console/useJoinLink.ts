import { useEffect, useReducer, useRef } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import type { PartyLine } from "@features/party/partyLine";
import { joinLink } from "./joinLink";

/** How long the lobby may take to connect. */
const LATE_MS = 12_000;
/** How long "You’re in Friday" stays. */
const READ_MS = 5000;

/**
 * Follows a friend's link into their party. `done` is called once there is
 * nothing left to do with it, for the page to take it out of its address.
 */
export function useJoinLink(
    code: string | undefined,
    line: PartyLine | null,
    done?: () => void
) {
    const { t } = useCyberTranslation();
    const [state, dispatch] = useReducer(joinLink, { step: "none" });
    const latest = useRef({ line, done });
    latest.current = { line, done };
    const { step } = state;
    useEffect(() => {
        dispatch(code ? { type: "open", code } : { type: "close" });
    }, [code]);
    useEffect(() => dispatch({ type: "line", line }), [line, step]);
    useEffect(() => {
        if (step === "waiting") {
            const timer = setTimeout(
                () => dispatch({ type: "late", line: latest.current.line }),
                LATE_MS
            );
            return () => clearTimeout(timer);
        }
        if (step === "joined") {
            const timer = setTimeout(
                () => dispatch({ type: "close" }),
                READ_MS
            );
            return () => clearTimeout(timer);
        }
        if (step !== "joining") return;
        let left = false;
        const answer = (error?: unknown) => {
            if (left) return;
            dispatch({
                type: "answered",
                line: latest.current.line,
                error:
                    error &&
                    lobbyErrorMessage(
                        error,
                        t("Couldn’t join the party. Try again.")
                    ),
            });
        };
        latest.current.line.joinByCode(code).then(() => answer(), answer);
        return () => {
            left = true;
        };
    }, [step, code]);
    // The first step is "none" too, before the link has been read.
    const opened = useRef(false);
    useEffect(() => {
        if (step !== "none") opened.current = true;
        else if (opened.current) {
            opened.current = false;
            latest.current.done?.();
        }
    }, [step]);
    return {
        state,
        join: () => dispatch({ type: "join" }),
        close: () => dispatch({ type: "close" }),
    };
}
