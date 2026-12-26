import { useEffect, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import type { PartyLine } from "@features/party/partyLine";

/** The server answers sooner than this, or not at all. */
const ANSWER_MS = 8000;

/** What went wrong, and the control it belongs beside (docs/feedback.md). */
export interface PartyFailure {
    at: string;
    message: string;
    retry: () => void;
}

/**
 * Asks the party for things and says how that went, by the name of the
 * control that was used: which ones are waiting, and which one failed.
 */
export function usePartyActions(line: PartyLine | null) {
    const { t } = useCyberTranslation();
    const latest = useRef(line);
    latest.current = line;
    const running = useRef(new Set<string>());
    const [busy, setBusy] = useState<readonly string[]>([]);
    const [failure, setFailure] = useState<PartyFailure>();
    const closed = useRef(false);
    const waiting = useRef(new Set<() => boolean>());

    useEffect(() => {
        for (const settle of [...waiting.current])
            if (settle()) waiting.current.delete(settle);
    });
    useEffect(() => {
        closed.current = false;
        return () => {
            closed.current = true;
            for (const settle of [...waiting.current]) settle();
            waiting.current.clear();
        };
    }, []);

    /** Resolves once the page has the party's code, a moment after `create`. */
    function arrival(id: string) {
        return new Promise<PartyLine>((resolve, reject) => {
            const timer = setTimeout(() => {
                waiting.current.delete(settle);
                reject(new Error(t("Couldn’t start a party. Try again.")));
            }, ANSWER_MS);
            function settle() {
                const now = latest.current;
                if (closed.current)
                    reject(new DOMException("Closed", "AbortError"));
                else if (now?.view?.id === id && now.view.joinCode)
                    resolve(now);
                else return false;
                clearTimeout(timer);
                return true;
            }
            if (!settle()) waiting.current.add(settle);
        });
    }
    /** The line once this visitor is in a party. Without one, it starts one. */
    async function party(): Promise<PartyLine> {
        const { view } = latest.current;
        if (view?.joinCode) return latest.current;
        return arrival(view?.id ?? (await latest.current.create()));
    }
    /** True when it worked. A second press meanwhile is the same press. */
    async function ask(
        at: string,
        run: (line: PartyLine) => Promise<unknown>,
        otherwise = t("Couldn’t update the party. Try again.")
    ): Promise<boolean> {
        if (running.current.has(at) || !latest.current) return false;
        const say = () => {
            if (!closed.current) setBusy([...running.current]);
        };
        running.current.add(at);
        say();
        setFailure(undefined);
        try {
            await run(latest.current);
            return true;
        } catch (error) {
            if (!closed.current)
                setFailure({
                    at,
                    message: lobbyErrorMessage(error, otherwise),
                    retry: () => void ask(at, run, otherwise),
                });
            return false;
        } finally {
            running.current.delete(at);
            say();
        }
    }
    return {
        ask,
        party,
        failure,
        /** Takes the message away, when the visitor has moved on. */
        forget: () => setFailure(undefined),
        waiting: (at: string) => busy.includes(at),
    };
}
export type PartyActions = ReturnType<typeof usePartyActions>;
