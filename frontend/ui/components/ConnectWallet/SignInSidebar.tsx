import React, {
    Fragment,
    ReactNode,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { emailStepCopy as copy } from "@components/modals/SignupProvider/ProviderButtons";
import type { ProviderButtonsReturnProps } from "@components/modals/SignupProvider/ProviderButtonsWrapper";
import type { Provider } from "@dapp/connect";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "@styles/brand";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import InlineError from "@ui/components/InlineError";
import ProfilePortrait from "@ui/components/ProfilePortrait";
import Sidebar from "@ui/components/Sidebar";
import { walletProviders } from "@ui/components/WalletButtons/walletProviders";
import Gmail from "@ui/icons/Gmail";
import Google from "@ui/icons/Google";
import Outlook from "@ui/icons/Outlook";

/** Shown first; the rest are one press away. */
const COMMON_WALLETS = 2;

const X_MARK =
    "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

type Props = Partial<ProviderButtonsReturnProps> & {
    onClose: () => void;
    /** Who is signing in, as the page shows them. */
    photo?: string;
    header?: ReactNode;
    lead?: ReactNode;
};

/**
 * Sign-in as a sidebar, with the ways in as rows like the account sidebar
 * that takes its place afterwards. `ProviderButtonsWrapper` hands it the
 * same state and actions as the sheet's buttons.
 */
export default function SignInSidebar({
    onClose,
    photo,
    header,
    lead,
    error,
    signInFailure,
    retrySignIn,
    shouldDisableButtons,
    isConnecting = {},
    onConnectClick,
    web2Loading,
    authWeb2AfterConnect,
    isEmailInputShowing,
    setShowEmailInput,
    email,
    setEmail,
    handleSendEmailLink,
    sendingEmailLink,
    resetEmailLink,
    emailSuccess,
}: Props) {
    const { t } = useCyberTranslation();
    const id = useId();
    const body = useRef<HTMLDivElement>(null);
    const [allWallets, setAllWallets] = useState(false);
    const busy = !!(shouldDisableButtons || web2Loading);
    const wallets = allWallets
        ? walletProviders
        : walletProviders.slice(0, COMMON_WALLETS);
    const step = !isEmailInputShowing
        ? "options"
        : emailSuccess
        ? "sent"
        : "email";

    // The control that was used goes away with its step. Put focus on what
    // comes next, or back on the row that led there.
    const shown = useRef({ step, allWallets });
    useEffect(() => {
        const last = shown.current;
        shown.current = { step, allWallets };
        const next =
            step !== last.step
                ? step === "options"
                    ? '[data-option="email"]'
                    : "input, a"
                : allWallets !== last.allWallets
                ? `[data-option="${walletProviders[COMMON_WALLETS].key}"]`
                : "";
        if (next) body.current.querySelector<HTMLElement>(next)?.focus();
    }, [step, allWallets]);

    const failure =
        signInFailure ??
        (error && {
            message: error,
            source: "",
            cancelled: false,
            canRetry: false,
        });
    // Beside the row that was used, when that row is on screen.
    const failedAt =
        failure && step === "options"
            ? ["twitter", "google", ...wallets.map(({ key }) => key)].find(
                  (key) => key === failure.source
              ) ?? "top"
            : "email";
    const notice = (place: string) =>
        failure &&
        failedAt === place && (
            <div className="notice" data-beside={place}>
                {failure.cancelled ? (
                    // Closing a request is a choice: said, but not as an error.
                    <p role="status">{t(failure.message)}</p>
                ) : (
                    <InlineError
                        message={t(failure.message)}
                        onRetry={failure.canRetry ? retrySignIn : undefined}
                    />
                )}
            </div>
        );

    // Rows stay focusable while one of them works, so focus isn't lost and
    // is still there when it didn't work out.
    const row = (start: () => void) => ({
        type: "button" as const,
        "aria-disabled": busy || undefined,
        onClick: () => {
            if (!busy) start();
        },
    });
    const option = (
        key: string,
        label: ReactNode,
        mark: ReactNode,
        start: () => void,
        waiting = false
    ) => (
        <Fragment key={key}>
            <button className="option" data-option={key} {...row(start)}>
                {mark}
                <span>{label}</span>
                {waiting ? (
                    <small role="status">{t("LOADING")}…</small>
                ) : (
                    <Icon name="forward" size={16} />
                )}
            </button>
            {notice(key)}
        </Fragment>
    );

    return (
        <Sidebar
            title={
                step === "sent"
                    ? t(copy.sentTitle)
                    : step === "email"
                    ? t("Sign in with email")
                    : header ?? t("Sign in to oncyber")
            }
            onBack={
                step === "options"
                    ? undefined
                    : () => {
                          resetEmailLink();
                          setShowEmailInput(false);
                      }
            }
            onClose={onClose}
        >
            <Body ref={body}>
                {step === "options" ? (
                    <>
                        <div className="intro">
                            <ProfilePortrait
                                src={photo}
                                className="portrait"
                                deferFallback={!!photo}
                            />
                            <p>
                                {lead ??
                                    t(
                                        "Sign in to explore, create and share your worlds."
                                    )}
                            </p>
                        </div>
                        {notice("top")}
                        <section aria-labelledby={`${id}-wallet`}>
                            <h3 id={`${id}-wallet`}>{t("Wallet")}</h3>
                            {wallets.map(({ key, title, logo }) =>
                                option(
                                    key,
                                    title,
                                    <img src={logo} alt="" />,
                                    () => void onConnectClick(key),
                                    !!isConnecting[key as Provider]
                                )
                            )}
                            {!allWallets && (
                                <button
                                    className="option more"
                                    aria-expanded={false}
                                    {...row(() => setAllWallets(true))}
                                >
                                    <Icon name="wallet" size={20} />
                                    <span>{t("More wallets")}</span>
                                    <Icon name="chevron" size={14} />
                                </button>
                            )}
                        </section>
                        <section aria-labelledby={`${id}-social`}>
                            <h3 id={`${id}-social`}>{t("Social and email")}</h3>
                            {option(
                                "twitter",
                                "X",
                                <svg
                                    aria-hidden="true"
                                    viewBox="0 0 24 24"
                                    className="x"
                                >
                                    <path fill="currentColor" d={X_MARK} />
                                </svg>,
                                () => void authWeb2AfterConnect("twitter"),
                                web2Loading === "twitter"
                            )}
                            {option(
                                "google",
                                "Google",
                                <Google />,
                                () => void authWeb2AfterConnect("google"),
                                web2Loading === "google"
                            )}
                            {option(
                                "email",
                                t("Email"),
                                <Icon name="mail" size={21} />,
                                () => setShowEmailInput(true),
                                web2Loading === "passwordless"
                            )}
                        </section>
                    </>
                ) : step === "email" ? (
                    <form
                        noValidate
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleSendEmailLink();
                        }}
                    >
                        <p>{t(copy.hint)}</p>
                        <label htmlFor={`${id}-email`}>
                            {t("Email address")}
                        </label>
                        <input
                            id={`${id}-email`}
                            type="email"
                            autoComplete="email"
                            placeholder={t("your@email.com")}
                            value={email}
                            readOnly={sendingEmailLink}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                        {notice("email")}
                        <ActionButton
                            type="submit"
                            $variant="blue"
                            aria-disabled={sendingEmailLink || undefined}
                        >
                            {t(sendingEmailLink ? "Sending…" : copy.send)}
                        </ActionButton>
                    </form>
                ) : (
                    <>
                        <p>
                            {t("We sent a sign-in link to {email}.", { email })}
                        </p>
                        <section>
                            {[
                                {
                                    href: "https://mail.google.com/",
                                    mark: <Gmail />,
                                    label: "Open Gmail",
                                },
                                {
                                    href: "https://outlook.live.com/",
                                    mark: <Outlook />,
                                    label: "Open Outlook",
                                },
                            ].map(({ href, mark, label }) => (
                                <a
                                    key={href}
                                    className="option"
                                    href={href}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    {mark}
                                    <span>{t(label)}</span>
                                    <Icon name="forward" size={16} />
                                </a>
                            ))}
                        </section>
                        <ActionButton type="button" onClick={resetEmailLink}>
                            {t("Try again or use another email")}
                        </ActionButton>
                    </>
                )}
            </Body>
        </Sidebar>
    );
}

const Body = styled.div`
    p {
        margin: 0;
        color: var(--oc-secondary);
        overflow-wrap: anywhere;
    }
    > :is(p, form) {
        padding: 0 8px;
    }
    .intro {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 12px 8px 20px;
        border-bottom: 1px solid var(--oc-line);
    }
    .portrait {
        width: 56px;
        height: 56px;
        flex: 0 0 56px;
    }
    section {
        margin-top: 24px;
    }
    h3 {
        margin: 0 8px 10px;
        color: var(--oc-muted);
        font: ${base.font.weight.regular} ${base.font.size.micro}px / 1.5
            var(--oc-mono);
        letter-spacing: 0.04em;
        text-transform: uppercase;
    }
    .option {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        min-height: 52px;
        margin: 2px 0;
        padding: 12px;
        border: 0;
        border-radius: var(--oc-radius-control);
        background: transparent;
        color: var(--oc-ink);
        font: inherit;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
        transition: background var(--oc-fast);
        -webkit-tap-highlight-color: transparent;
    }
    .option > span {
        flex: 1;
        min-width: 0;
        font-weight: ${base.font.weight.medium};
    }
    .option > :first-child {
        width: 22px;
        height: 22px;
        flex: none;
        object-fit: contain;
    }
    .option > .x {
        padding: 2px;
    }
    .option > :last-child {
        flex: none;
        color: var(--oc-muted);
        font-size: ${base.font.size.sm}px;
    }
    .option.more {
        color: var(--oc-secondary);
    }
    .option:is(:hover, :focus-visible):not([aria-disabled]) {
        background: var(--oc-surface);
        color: var(--oc-ink);
    }
    .option[aria-disabled] {
        cursor: not-allowed;
        > :not(small) {
            opacity: 0.45;
        }
    }
    .notice {
        margin: 4px 0 8px;
        > p {
            padding: 4px 12px;
            color: var(--oc-muted);
            font-size: ${base.font.size.md}px;
        }
    }
    label {
        display: block;
        margin: 24px 0 8px;
        font-weight: ${base.font.weight.medium};
    }
    input {
        width: 100%;
        height: 48px;
        padding: 0 14px;
        border: 1px solid ${base.color.line.hover};
        border-radius: var(--oc-radius-control);
        background: ${landing.color.canvas};
        color: var(--oc-ink);
        /* 16 px: iOS zooms into smaller fields. */
        font: ${base.font.weight.regular} 16px/1.5 var(--oc-font);
    }
    input::placeholder {
        color: var(--oc-muted);
        opacity: 1;
    }
    form > .notice {
        margin: 12px 0 0;
    }
    form > button {
        width: 100%;
        min-height: 48px;
        margin-top: 16px;
    }
    section + button {
        width: calc(100% - 16px);
        margin: 20px 8px 0;
    }
`;
