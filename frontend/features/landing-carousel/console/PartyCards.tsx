import { useState, type ReactNode } from "react";
import styled, { css } from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { PartyInvite, PartyLine } from "@features/party/partyLine";
import { ActionButton } from "@styles/brand";
import { baseTokens as base } from "@styles/tokens";
import InlineError from "@ui/components/InlineError";
import { promptGlass } from "@ui/components/PromptGlass";
import type { JoinLink } from "./joinLink";
import { usePartyActions } from "./usePartyActions";

/**
 * A question from a party: one sentence, and yes or no. It looks the same in
 * the Party sidebar, in the chat and over Home, where it floats.
 */
function PartyCard({
    floating,
    title,
    detail,
    children,
    ...marks
}: {
    floating?: boolean;
    title: ReactNode;
    detail?: ReactNode;
    children?: ReactNode;
    [mark: `data-${string}`]: string | undefined;
}) {
    return (
        <Card {...marks} $floating={floating} data-party-card="">
            <div role="status">
                <p>{title}</p>
                {detail && <small>{detail}</small>}
            </div>
            {children}
        </Card>
    );
}

/** Whoever asked this visitor into a party, the newest first. */
export function InviteCards({
    line,
    ...look
}: {
    line: PartyLine | null;
    floating?: boolean;
    /** The first one takes the focus of the sidebar it opens in. */
    preferred?: boolean;
}) {
    if (!line?.invites.length) return null;
    // Over the page they wait their turn. The Party page has them all.
    const invites = [...line.invites].reverse();
    if (look.floating) invites.length = 1;
    return (
        <>
            {invites.map((invite) => (
                <InviteCard key={invite.id} {...{ line, invite, ...look }} />
            ))}
        </>
    );
}

function InviteCard({
    line,
    invite: { id, from, partyName },
    floating,
    preferred,
}: {
    line: PartyLine;
    invite: PartyInvite;
    floating?: boolean;
    preferred?: boolean;
}) {
    const { t } = useCyberTranslation();
    const { ask, waiting, failure } = usePartyActions(line);
    const [joining, setJoining] = useState(false);
    const busy = waiting(id);
    function answer(accepted: boolean) {
        setJoining(accepted);
        void ask(id, (line) => line.answer(id, accepted));
    }
    return (
        <PartyCard
            floating={floating}
            title={t("{name} invited you to {party}.", {
                name: from.name,
                party: partyName,
            })}
            detail={leaving(line, t)}
        >
            <div className="row">
                <ActionButton
                    $shape="pill"
                    $variant="white"
                    data-preferred={preferred ? "" : undefined}
                    aria-disabled={busy || undefined}
                    onClick={() => answer(true)}
                >
                    {t(busy && joining ? "Joining…" : "Join party")}
                </ActionButton>
                <ActionButton
                    $shape="pill"
                    aria-disabled={busy || undefined}
                    onClick={() => answer(false)}
                >
                    {t("Not now")}
                </ActionButton>
            </div>
            <InlineError
                message={failure?.message}
                onRetry={failure?.retry}
                retryLabel={t("Retry")}
            />
        </PartyCard>
    );
}

/** How far a friend's link has come (joinLink.ts). */
export function JoinLinkCard({
    state,
    join,
    close,
    floating,
}: {
    state: JoinLink;
    join: () => void;
    close: () => void;
    floating?: boolean;
}) {
    const { t } = useCyberTranslation();
    const { step } = state;
    if (step === "none") return null;
    const asks = step === "asking";
    // Without a message this lobby has no parties: nothing to try again.
    const refused = step === "failed" && !!state.message;
    return (
        <PartyCard
            floating={floating}
            data-machine="party-link"
            data-state={step}
            title={
                asks
                    ? t("A friend invited you to their party.")
                    : step === "joined"
                    ? t("You’re in {party}.", { party: state.party })
                    : step === "failed"
                    ? state.message ||
                      t("Parties aren’t available here right now.")
                    : t("Joining the party…")
            }
            detail={
                asks
                    ? t("You leave {party} when you join.", {
                          party: state.party,
                      })
                    : undefined
            }
        >
            {(asks || step === "failed") && (
                <div className="row">
                    {(asks || refused) && (
                        <ActionButton
                            $shape="pill"
                            $variant="white"
                            onClick={join}
                        >
                            {t(asks ? "Join party" : "Try again")}
                        </ActionButton>
                    )}
                    <ActionButton $shape="pill" onClick={close}>
                        {t(asks ? "Not now" : "Close")}
                    </ActionButton>
                </div>
            )}
        </PartyCard>
    );
}

/** Joining another party leaves the one the visitor is in with friends. */
function leaving(
    line: PartyLine | null,
    t: ReturnType<typeof useCyberTranslation>["t"]
) {
    const view = line?.view;
    return view?.members.length > 1
        ? t("You leave {party} when you join.", { party: view.name })
        : undefined;
}

const Card = styled.article<{ $floating?: boolean }>`
    display: grid;
    gap: 12px;
    padding: 14px 14px 14px 16px;
    border-radius: ${base.radius.card}px;
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.5
        var(--oc-font);
    letter-spacing: normal;
    text-align: start;
    ${({ $floating }) =>
        $floating
            ? css`
                  ${promptGlass}
                  pointer-events: auto;
              `
            : css`
                  border: 1px solid var(--oc-line-strong);
                  background: var(--oc-surface);
              `}
    && p {
        margin: 0;
        color: inherit;
        overflow-wrap: anywhere;
    }
    small {
        display: block;
        margin-top: 2px;
        color: var(--oc-secondary);
        font-size: ${base.font.size.md}px;
    }
    .row {
        display: flex;
        gap: 8px;
    }
    .row > * {
        flex: 1;
    }
`;
