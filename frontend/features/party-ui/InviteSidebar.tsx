import React from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "@features/landing-carousel/components/Icon";
import { useAccountSummary } from "@features/landing-carousel/components/useAccountSummary";
import { InviteCards } from "@features/landing-carousel/console/PartyCards";
import {
    Body,
    Faces,
    InviteLink,
} from "@features/landing-carousel/console/PartySidebar";
import { usePartyActions } from "@features/landing-carousel/console/usePartyActions";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { useFriends } from "@features/oncyber-menu/useFriends";
import { usePartyLine } from "@features/party/partyLine";
import InlineError from "@ui/components/InlineError";
import Sidebar from "@ui/components/Sidebar";

/**
 * Bringing people along, from any game or space: who asked this visitor,
 * the link that brings anyone, and their friends. The site's one sidebar,
 * with the parts Home's Party page has, over whatever it was opened from.
 */
export default function InviteSidebar({
    onFriends,
    onClose,
}: {
    /** Friend codes, requests and privacy (features/social/FriendsPanel). */
    onFriends(): void;
    onClose(): void;
}) {
    const { t } = useCyberTranslation();
    const line = usePartyLine();
    // Without parties here there is still the lobby to meet in.
    const party = line?.supported ? line : null;
    const actions = usePartyActions(party);
    const { photo } = useAccountSummary();
    const { friends, requests, state, load } = useFriends();
    const members = party?.view?.members ?? [];
    const others = members.length > 1;
    const full = !!party && members.length >= party.limit;
    return (
        <Sidebar
            title={t("Invite friends")}
            note={
                others &&
                t("{count} of {limit}", {
                    count: members.length,
                    limit: party.limit,
                })
            }
            onClose={onClose}
            data-invite-friends=""
        >
            <Body>
                <InviteCards line={party} preferred />
                <div className="intro" data-welcome={!others || undefined}>
                    <Faces
                        people={
                            members.length
                                ? members.map(({ id, name, avatar, self }) => ({
                                      id,
                                      name,
                                      face: self ? photo || avatar : avatar,
                                  }))
                                : [{ id: "you", name: t("You"), face: photo }]
                        }
                        full={full}
                        welcoming={!others}
                    />
                    <p>
                        {others && (
                            <strong>
                                <bdi>{party.view.name}</bdi>
                            </strong>
                        )}
                        {t(
                            others && party.lasting
                                ? "Your party stays with you from game to game."
                                : "Play together"
                        )}
                    </p>
                </div>
                <InviteLink
                    {...{ party, actions, full }}
                    variant={party?.invites.length ? undefined : "white"}
                    preferred=""
                />
                {state !== "none" && (
                    <section aria-labelledby="invite-friends-list">
                        <h3 id="invite-friends-list">{t("Your friends")}</h3>
                        {state === "loading" && (
                            <p className="connection" role="status">
                                {t("Loading your friends…")}
                            </p>
                        )}
                        {state === "signed-out" && (
                            <p className="connection">
                                {t("Sign in to keep a list of friends.")}
                            </p>
                        )}
                        <InlineError
                            message={
                                state === "failed" &&
                                t("Couldn’t load your friends.")
                            }
                            onRetry={load}
                            retryLabel={t("Retry")}
                        />
                        {friends.map(({ uid, name, online }) => (
                            <div key={uid} data-away={!online || undefined}>
                                <div className="option still">
                                    <PersonPortrait name={name} size={32} />
                                    <span>
                                        <bdi title={name}>{name}</bdi>
                                    </span>
                                    <small data-ready={online || undefined}>
                                        {t(online ? "Online" : "Offline")}
                                    </small>
                                </div>
                            </div>
                        ))}
                        {state === "ready" && (
                            <button
                                type="button"
                                className="option"
                                onClick={onFriends}
                            >
                                <Icon name="people" />
                                <span>
                                    {t(
                                        friends.length
                                            ? "Friends and requests"
                                            : "Add a friend"
                                    )}
                                </span>
                                <small>{requests || null}</small>
                            </button>
                        )}
                    </section>
                )}
            </Body>
        </Sidebar>
    );
}
