import { useCyberTranslation } from "@components/context/I18nContext";
import Link from "@components/InAppLink";
import { baseTokens as base, actionTokens as action } from "@styles/tokens";
import styled from "styled-components";
import type { FriendSuggestions as FriendSuggestionsData } from "./useFriendSuggestions";

/** A public profile, separate from the people in this room. */
export default function FriendSuggestions({
    suggestions,
    signIn,
    compact,
}: {
    suggestions?: FriendSuggestionsData;
    signIn: () => void;
    compact?: boolean;
}) {
    const { t } = useCyberTranslation();
    const person = suggestions?.people[0];
    if (!person) return null;
    const { name, state, avatar, uid } = person;
    const handle = `@${name}`;
    const label =
        state === "profile"
            ? t("View profile")
            : state === "sending"
            ? t("Sending…")
            : state === "sent"
            ? t("Sent")
            : state === "failed"
            ? t("Retry")
            : t("Add friend");
    const locked = state === "sending" || state === "sent";
    return (
        <Suggestion
            data-friend-suggestion=""
            data-compact={compact || undefined}
        >
            <h3>{t("Suggested")}</h3>
            <div className="suggested-person">
                {avatar && (
                    <img
                        key={avatar}
                        src={avatar}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                            e.currentTarget.hidden = true;
                        }}
                    />
                )}
                <bdi title={handle}>{handle}</bdi>
            </div>
            {state === "profile" ? (
                <Link
                    className="suggested-action"
                    href={`/@${encodeURIComponent(name)}`}
                    aria-label={`${label} · ${handle}`}
                >
                    {label}
                </Link>
            ) : (
                <button
                    className="suggested-action"
                    type="button"
                    aria-label={`${label} · ${handle}`}
                    title={
                        suggestions.guest
                            ? t("Sign in to add a friend")
                            : undefined
                    }
                    disabled={locked}
                    aria-live="polite"
                    onClick={() => {
                        if (suggestions.guest) signIn();
                        else void suggestions.add(uid);
                    }}
                >
                    {label}
                </button>
            )}
            {state === "failed" && (
                <span role="status">{t("Request failed")}</span>
            )}
        </Suggestion>
    );
}

const Suggestion = styled.section`
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 10px;
    padding: 0 8px;
    font: ${base.font.weight.medium} 15px/1.3 var(--oc-font);
    letter-spacing: -0.015em;
    color: ${base.color.ink};

    && h3,
    [role="status"] {
        grid-column: 1 / -1;
        margin: 0;
        color: ${base.color.secondary};
        font: inherit;
        font-size: ${base.font.size.md}px;
        text-transform: none;
        letter-spacing: inherit;
    }
    .suggested-person {
        display: flex;
        gap: 10px;
        align-items: center;
        img {
            flex: none;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            object-fit: cover;
        }
        bdi {
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
        }
    }
    .suggested-action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid ${base.color.line.strong};
        border-radius: ${action.radius.pill}px;
        background: ${base.color.line.subtle};
        color: inherit;
        text-decoration: none;
        white-space: nowrap;
        cursor: pointer;
        font: inherit;
        letter-spacing: inherit;
        font-size: ${base.font.size.md}px;
        min-height: 36px;
        padding: 0 14px;
        &:hover:not(:disabled) {
            background: ${base.color.line.default};
        }
        &:focus-visible,
        [data-pad] &:focus {
            outline: ${base.focus.width}px solid ${base.color.white};
            outline-offset: ${base.focus.offset}px;
        }
        &:disabled {
            color: ${base.color.secondary};
            background: none;
            border-color: transparent;
            cursor: default;
        }
    }
    &[data-compact] {
        margin: 6px 4px 0;
        padding: 7px 4px 1px;
        border-top: 1px solid ${base.color.line.default};
        gap: 4px 6px;
        font-size: ${base.font.size.sm}px;
        h3,
        .suggested-action,
        [role="status"] {
            font-size: ${base.font.size.xs}px;
        }
        .suggested-action {
            min-height: 30px;
            padding: 0 9px;
        }
        .suggested-person {
            gap: 6px;
            img {
                width: 24px;
                height: 24px;
            }
        }
    }
`;
