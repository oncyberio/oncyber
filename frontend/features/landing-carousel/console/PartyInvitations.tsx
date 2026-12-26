import {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { PartyLine } from "@features/party/partyLine";
import { ActionButton } from "@styles/brand";
import InlineError from "@ui/components/InlineError";
import type { SocialConnection } from "./SocialSession";
import { contacts } from "./SocialThreads";
import { usePartyActions } from "./usePartyActions";

const INVITE_MS = 120_000;
const Invitations = createContext<ReturnType<typeof useInvitations> | null>(
    null
);

/** A visit has one set of pending invitations, shared by Party and DMs. */
export function PartyInvitations({
    line,
    social,
    children,
}: {
    line: PartyLine | null;
    social: SocialConnection;
    children: ReactNode;
}) {
    const invitations = useInvitations(line, social);
    return (
        <Invitations.Provider value={invitations}>
            {children}
        </Invitations.Provider>
    );
}

function useInvitations(line: PartyLine | null, social: SocialConnection) {
    const party =
        line?.supported && social.status === "connected" ? line : null;
    const actions = usePartyActions(party);
    const { players, messages, sessionId } = social;
    const people = useMemo(
        () => contacts(social),
        [players, messages, sessionId]
    );
    const [invited, setInvited] = useState<Record<string, number>>({});
    const view = party?.view;
    const active = useRef(view?.id);
    active.current = view?.id;
    useEffect(() => {
        if (!view) setInvited({});
    }, [view?.id, sessionId]);
    useEffect(() => {
        const next = Math.min(...Object.values(invited));
        if (!Number.isFinite(next)) return;
        const timer = setTimeout(
            () =>
                setInvited((old) =>
                    Object.fromEntries(
                        Object.entries(old).filter(([, end]) => end > next)
                    )
                ),
            next - Date.now()
        );
        return () => clearTimeout(timer);
    }, [invited]);

    function forPerson(id: string) {
        const peer = people.get(id);
        if (
            !party ||
            !peer?.online ||
            (view &&
                (!view.leader ||
                    view.members.length >= party.limit ||
                    view.members.some((member) => member.id === id)))
        )
            return;
        const asked = !!invited[id];
        const waiting = actions.waiting(id);
        const invite = () => {
            if (asked || waiting) return;
            void actions.ask(id, async (current) => {
                const ready = current.view ? current : await actions.party();
                await ready.invite(id);
                if (active.current === ready.view?.id)
                    setInvited((old) => ({
                        ...old,
                        [id]: Date.now() + INVITE_MS,
                    }));
            });
        };
        return {
            name: peer.name,
            asked,
            waiting,
            invite,
            error:
                actions.failure?.at === id
                    ? actions.failure.message
                    : undefined,
        };
    }
    return { forPerson, actions, party };
}

/** Explicitly starting a party from Chats is different from viewing the sidebar. */
export function useChatParty() {
    return useContext(Invitations);
}

/** The menu and the conversation both respect the same leadership and capacity rules. */
export function InvitePerson({ id }: { id: string }) {
    const { t } = useCyberTranslation();
    const invitation = useChatParty()?.forPerson(id);
    if (!invitation) return null;
    const { name, asked, waiting, invite } = invitation;
    return (
        <ActionButton
            type="button"
            $shape="pill"
            data-invite-person=""
            aria-disabled={asked || waiting || undefined}
            aria-label={t(asked ? "{name} is invited" : "Invite {name}", {
                name,
            })}
            onClick={invite}
        >
            {t(asked ? "Invited" : "Invite")}
        </ActionButton>
    );
}

export function InviteFailure({ id }: { id: string }) {
    const { t } = useCyberTranslation();
    const shared = useChatParty();
    if (id === "new-party" && shared?.actions.failure?.at === id)
        return (
            <InlineError
                message={shared.actions.failure.message}
                onRetry={shared.actions.failure.retry}
                retryLabel={t("Retry")}
            />
        );
    const invitation = shared?.forPerson(id);
    return invitation?.error ? (
        <InlineError
            message={invitation.error}
            onRetry={invitation.invite}
            retryLabel={t("Retry")}
        />
    ) : null;
}
