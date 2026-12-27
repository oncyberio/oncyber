import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "@features/landing-carousel/components/Icon";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { copyLink } from "@features/party-ui/copyLink";
import { ActionButton } from "@styles/brand";
import { sidebarRows } from "@styles/brand/sidebar";
import { baseTokens as base } from "@styles/tokens";
import InlineError from "@ui/components/InlineError";
import Sidebar from "@ui/components/Sidebar";

type Person = { uid: string; name: string; online?: boolean };
type Privacy = {
    presence: "friends" | "nobody";
    activity: "friends" | "nobody";
    friendRequests: "everyone" | "nobody";
};
type Snapshot = {
    code: string;
    friends: Person[];
    incoming: Person[];
    outgoing: Person[];
    blocked: Person[];
    privacy: Privacy;
};
/** What a request can ask of the server about one person. */
type Operation =
    | "accept"
    | "decline"
    | "cancel"
    | "remove"
    | "block"
    | "unblock";

const REFRESH_MS = 5000;
const COPIED_MS = 2000;

const SHARING: { key: keyof Privacy; on: string; label: string }[] = [
    {
        key: "presence",
        on: "friends",
        label: "Show friends when I’m online",
    },
    {
        key: "activity",
        on: "friends",
        label: "Share my activity with friends",
    },
    {
        key: "friendRequests",
        on: "everyone",
        label: "Accept new friend requests",
    },
];

/**
 * The visitor's friends: their code, requests both ways, and what friends
 * may see of them. The account opens it, and so does inviting friends.
 */
export default function FriendsPanel({
    onBack,
    onClose,
}: {
    /** It was reached from another sidebar. */
    onBack?(): void;
    onClose(): void;
}) {
    const { t } = useCyberTranslation();
    const [data, setData] = useState<Snapshot>(null);
    const [code, setCode] = useState("");
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const own = useId();
    const other = useId();
    const controller = useRef<AbortController>(null);
    const revision = useRef(0);
    const working = useRef(false);

    const call = useCallback(async (operation: string, input = {}) => {
        const response = await fetch("/api/social", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...input, operation }),
            signal: controller.current?.signal,
        });
        const result = await response.json();
        if (!response.ok)
            throw new Error(
                result.error === "UNKNOWN_CODE"
                    ? "That friend code was not found."
                    : response.status === 401
                    ? "Please sign in again."
                    : "Could not update friends. Please try again."
            );
        return result;
    }, []);
    const load = useCallback(async () => {
        const current = ++revision.current;
        const stale = () =>
            current !== revision.current || controller.current?.signal.aborted;
        try {
            const next = await call("snapshot");
            if (stale()) return;
            setData(next);
            setError("");
        } catch (reason) {
            if (!stale()) setError(reason.message);
        }
    }, [call]);
    useEffect(() => {
        controller.current = new AbortController();
        void load();
        const timer = setInterval(() => {
            if (!working.current && document.visibilityState !== "hidden")
                void load();
        }, REFRESH_MS);
        return () => {
            controller.current.abort();
            revision.current++;
            clearInterval(timer);
        };
    }, [load]);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), COPIED_MS);
        return () => clearTimeout(timer);
    }, [copied]);

    const mutate = async (operation: string, input = {}) => {
        if (working.current) return;
        const { signal } = controller.current;
        working.current = true;
        revision.current++;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const result = await call(operation, input);
            if (signal.aborted) return;
            if (operation === "request") {
                setCode("");
                setNotice(
                    result.status === "friends"
                        ? "You are already friends."
                        : "Friend request sent."
                );
            }
            await load();
        } catch (reason) {
            if (!signal.aborted) setError(reason.message);
        } finally {
            working.current = false;
            if (!signal.aborted) setBusy(false);
        }
    };
    const row = (
        person: Person,
        state: string,
        ...actions: [string, Operation][]
    ) => (
        <div className="option still" key={person.uid}>
            <PersonPortrait name={person.name} size={32} />
            <span>
                <bdi title={person.name}>{person.name}</bdi>
                {state && <small>{t(state)}</small>}
            </span>
            <span className="buttons">
                {actions.map(([label, operation]) => (
                    <button
                        key={operation}
                        type="button"
                        aria-label={`${t(label)} ${person.name}`}
                        aria-disabled={busy || undefined}
                        onClick={() =>
                            void mutate(operation, { uid: person.uid })
                        }
                    >
                        {t(label)}
                    </button>
                ))}
            </span>
        </div>
    );

    return (
        <Sidebar
            title={t("Friends")}
            onBack={onBack}
            onClose={onClose}
            data-friends=""
        >
            <Body>
                <InlineError
                    message={error && t(error)}
                    onRetry={() => void load()}
                    retryLabel={t("Retry")}
                />
                {!data && !error && (
                    <p role="status">{t("Loading your friends…")}</p>
                )}
                {data && (
                    <>
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (code.trim())
                                    void mutate("request", {
                                        code: code.trim(),
                                    });
                            }}
                        >
                            <label htmlFor={other}>{t("Add a friend")}</label>
                            <div className="field">
                                <input
                                    id={other}
                                    value={code}
                                    onChange={(event) =>
                                        setCode(event.target.value)
                                    }
                                    maxLength={40}
                                    autoComplete="off"
                                    placeholder={t("Enter their friend code")}
                                />
                                <ActionButton
                                    type="submit"
                                    $shape="pill"
                                    $variant={code.trim() ? "white" : undefined}
                                    disabled={busy || !code.trim()}
                                >
                                    {t("Send request")}
                                </ActionButton>
                            </div>
                        </form>
                        <p role="status">{notice && t(notice)}</p>
                        <label htmlFor={own}>{t("Your friend code")}</label>
                        <div className="field">
                            <input
                                id={own}
                                readOnly
                                value={data.code}
                                onFocus={(event) => event.target.select()}
                            />
                            <ActionButton
                                $shape="pill"
                                onClick={() =>
                                    void copyLink(data.code).then(
                                        () => setCopied(true),
                                        () =>
                                            document
                                                .getElementById(own)
                                                ?.focus()
                                    )
                                }
                            >
                                <Icon
                                    name={copied ? "check" : "copy"}
                                    size={16}
                                />
                                <span aria-live="polite">
                                    {t(copied ? "Copied" : "Copy")}
                                </span>
                            </ActionButton>
                        </div>
                        {data.incoming.length + data.outgoing.length > 0 && (
                            <section>
                                <h3>{t("Requests")}</h3>
                                {data.incoming.map((person) =>
                                    row(
                                        person,
                                        "",
                                        ["Accept", "accept"],
                                        ["Decline", "decline"],
                                        ["Block", "block"]
                                    )
                                )}
                                {data.outgoing.map((person) =>
                                    row(person, "Request sent", [
                                        "Cancel",
                                        "cancel",
                                    ])
                                )}
                            </section>
                        )}
                        <section>
                            <h3>{t("Your friends")}</h3>
                            {!data.friends.length && (
                                <p>
                                    {t(
                                        "Share your code to add your first friend."
                                    )}
                                </p>
                            )}
                            {data.friends.map((person) =>
                                row(
                                    person,
                                    person.online ? "Online" : "Offline",
                                    ["Remove", "remove"],
                                    ["Block", "block"]
                                )
                            )}
                        </section>
                        <section>
                            <h3>{t("Privacy")}</h3>
                            {SHARING.map(({ key, on, label }) => {
                                const shared = data.privacy[key] === on;
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        className="option"
                                        role="switch"
                                        aria-checked={shared}
                                        aria-disabled={busy || undefined}
                                        onClick={() =>
                                            void mutate("privacy", {
                                                [key]: shared ? "nobody" : on,
                                            })
                                        }
                                    >
                                        <span>{t(label)}</span>
                                        <small>
                                            {t(shared ? "On" : "Off")}
                                        </small>
                                    </button>
                                );
                            })}
                        </section>
                        {data.blocked.length > 0 && (
                            <section>
                                <h3>{t("Blocked accounts")}</h3>
                                {data.blocked.map((person) =>
                                    row(person, "", ["Unblock", "unblock"])
                                )}
                            </section>
                        )}
                    </>
                )}
            </Body>
        </Sidebar>
    );
}

const Body = styled.div`
    ${sidebarRows}
    p {
        padding: 0 8px;
    }
    p:empty {
        display: none;
    }
    label {
        margin: 12px 8px 8px;
    }
    .field {
        display: flex;
        gap: 8px;
        > input {
            flex: 1;
            min-width: 0;
        }
        > button {
            flex: none;
            min-height: 48px;
        }
    }
    .option {
        gap: 12px;
        margin: 0;
        padding-block: 8px;
        bdi,
        > span > small {
            display: block;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        > span > small {
            color: var(--oc-muted);
            font-size: ${base.font.size.sm}px;
            font-weight: ${base.font.weight.regular};
        }
    }
    /* These have no picture before their words. */
    .option[role="switch"] > :first-child {
        flex: 1;
        width: auto;
        height: auto;
    }
    .option.still {
        cursor: default;
        &:hover {
            background: none;
        }
    }
    .option > .buttons {
        flex: none;
        display: flex;
        gap: 2px;
        button {
            min-height: 40px;
            margin: 0;
            padding: 0 10px;
            border: 0;
            border-radius: var(--oc-radius-control);
            background: none;
            color: var(--oc-secondary);
            font: inherit;
            font-size: ${base.font.size.md}px;
            font-weight: ${base.font.weight.regular};
            cursor: pointer;
            &:hover {
                background: var(--oc-hover);
                color: var(--oc-ink);
            }
        }
        button:first-child {
            color: var(--oc-ink);
        }
    }
`;
