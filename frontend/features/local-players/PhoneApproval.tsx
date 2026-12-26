import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { OncyberLockup } from "@features/studio/components/OncyberLockup";
import { ActionButton, brandFoundation } from "@styles/brand";
import { baseTokens as base } from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";

export type PhoneApprovalProps = { player: number; host: string } & (
    | { state: "signed-out"; onSignIn(): void; onDecline(): void }
    | { state: "review"; name: string; onApprove(): void; onDecline(): void }
    | { state: "error"; onRetry(): void }
    | { state: "waiting" | "expired" | "declined" | "joined" }
);

// The phone route owns the invitation, identity and approval. Display names
// here are labels only. Signing in must always lead to a separate review.
export default function PhoneApproval(props: PhoneApprovalProps) {
    const { t } = useCyberTranslation();
    const { state, player, host } = props;
    const choosing = state === "review" || state === "signed-out";
    const [title, detail] = choosing
        ? [
              t("Join as Player {player}?", { player }),
              t(
                  "Check the code on the screen you’re playing on. Only your public display name is shared for local play."
              ),
          ]
        : {
              waiting: [t("Connecting…"), t("Keep this page open.")],
              joined: [
                  t("You’re Player {player}", { player }),
                  t("Pick up your controller to play."),
              ],
              expired: [
                  t("Code expired"),
                  t("Scan a new code on the other screen."),
              ],
              declined: [t("Invite declined"), t("You can close this page.")],
              error: [
                  t("Couldn’t connect"),
                  t("Check your connection and try again."),
              ],
          }[state];

    return (
        <Screen>
            <section>
                <OncyberLockup />
                <div
                    role={state === "error" ? "alert" : "status"}
                    aria-atomic="true"
                >
                    <h1>{title}</h1>
                    <p>{detail}</p>
                </div>
                {choosing && (
                    <>
                        <dl>
                            <dt>{t("Host")}</dt>
                            <dd>
                                <bdi>{host}</bdi>
                            </dd>
                            {state === "review" && (
                                <>
                                    <dt>{t("Playing as")}</dt>
                                    <dd>
                                        <bdi>{props.name}</bdi>
                                    </dd>
                                </>
                            )}
                        </dl>
                        <ActionButton
                            $variant="white"
                            onClick={
                                state === "review"
                                    ? props.onApprove
                                    : props.onSignIn
                            }
                        >
                            {t(
                                state === "review"
                                    ? "Join party"
                                    : "Sign in to continue"
                            )}
                        </ActionButton>
                        <ActionButton onClick={props.onDecline}>
                            {t("Decline")}
                        </ActionButton>
                    </>
                )}
                {state === "error" && (
                    <ActionButton $variant="white" onClick={props.onRetry}>
                        {t("Try again")}
                    </ActionButton>
                )}
            </section>
        </Screen>
    );
}

const { space } = ui;
const Screen = styled.main`
    ${brandFoundation}
    display: grid;
    place-items: center;
    min-height: 100svh;
    padding: ${space.large}px;
    box-sizing: border-box;
    font-size: 16px;
    color: ${base.color.ink};
    background: var(--oc-canvas);
    text-align: center;
    section {
        width: min(100%, 372px);
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: ${space.small}px;
    }
    h1 {
        margin: ${space.large}px 0 ${space.medium}px;
        font: ${base.font.weight.medium} ${ui.mobileTitle} / 1.08 var(--oc-font);
        letter-spacing: -0.045em;
        text-wrap: balance;
    }
    p {
        margin: 0 0 ${space.large}px;
        color: ${ui.secondary};
        text-wrap: balance;
    }
    dl {
        width: 100%;
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: ${space.medium}px;
        text-align: left;
        margin: 0 0 ${space.large}px;
        padding: ${space.row}px;
        box-sizing: border-box;
        background: var(--oc-panel);
        border-radius: ${base.radius.card}px;
        color: ${ui.secondary};
    }
    dd {
        color: ${base.color.white};
        margin: 0;
        overflow-wrap: anywhere;
        text-align: right;
    }
    button {
        width: 100%;
        min-height: 48px;
        font-size: inherit;
        white-space: normal;
    }
`;
