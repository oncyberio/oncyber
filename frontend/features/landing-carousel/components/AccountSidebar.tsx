import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/router";
import styled from "styled-components";
import dynamic from "next/dynamic";
import Link from "@components/InAppLink";
import { WalletCard } from "./WalletCard";
import type { AccountWallet } from "@features/games/commerce/accountWallet";
import type { PendingCheckout } from "@features/games/commerce/mainnet/CheckoutProfile";
import ProfilePortrait from "@ui/components/ProfilePortrait";
import Sidebar from "@ui/components/Sidebar";
import { sidebarRows } from "@styles/brand/sidebar";
import { baseTokens as base } from "@styles/tokens";
import Icon from "./Icon";
import { MY_SPACES_HREF } from "../yourSpaces";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";
import { MY_GAMES_HREF } from "@features/games/mine/model";
import { amplitude_logAnalyticsEvent } from "@utils/analytics";
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES } from "locales/language";
import { useCyberTranslation } from "@components/context/I18nContext";

const Profile = dynamic(
    () => import("@components/modals/AccountDashboard/Profile"),
    {
        ssr: false,
        loading: ({ error }) => (
            <p role="status">
                {error
                    ? "Couldn’t load profile. Try again."
                    : "Loading profile…"}
            </p>
        ),
    }
);

type Props = {
    id: string;
    name: string;
    detail: string;
    wallet?: AccountWallet;
    checkout?: { item?: PendingCheckout };
    guestLabel?: string;
    onWallet(): void;
    photo?: string;
    initialFocus?: "first" | "last";
    startEditing?: boolean;
    onClose(): void;
    onEditProfile(): void;
    onConnections(): void;
    onFriends(): void;
    onSignOut(): void;
};

/** Same pathname and query parameters, in any order; the hash is ignored. */
export function sameRoute(current: string | undefined, href: string) {
    if (!current) return false;
    const a = new URL(current, "http://x");
    const b = new URL(href, "http://x");
    if (a.pathname !== b.pathname) return false;
    a.searchParams.sort();
    b.searchParams.sort();
    return a.searchParams.toString() === b.searchParams.toString();
}

/**
 * The visitor's account, in the site's one sidebar: who they are, what they
 * have, their worlds and their settings. It opens from their picture, over
 * the landing, the menu, a world, or a payment that is still open.
 */
export default function AccountSidebar({
    id,
    name,
    detail,
    wallet,
    checkout,
    guestLabel,
    onWallet,
    photo,
    initialFocus = "first",
    startEditing = false,
    onClose,
    onEditProfile,
    onConnections,
    onFriends,
    onSignOut,
}: Props) {
    const body = useRef<HTMLDivElement>(null);
    const pencil = useRef<HTMLButtonElement>(null);
    const [editing, setEditing] = useState(startEditing);
    const { t, i18n, switchI18n } = useCyberTranslation();
    const [languagesOpen, setLanguagesOpen] = useState(false);
    const router = useRouter();

    const done = () => {
        if (startEditing) return onClose();
        flushSync(() => setEditing(false));
        pencil.current?.focus({ preventScroll: true });
    };
    // It is gone before what it opens takes the focus.
    const finish = (action?: () => void) => {
        if (!action) return onClose();
        flushSync(onClose);
        action();
    };

    useEffect(() => {
        if (startEditing) return;
        const items = body.current.querySelectorAll<HTMLElement>(
            "[data-account-item]"
        );
        items[initialFocus === "last" ? items.length - 1 : 0]?.focus({
            preventScroll: initialFocus !== "last",
        });
    }, []);

    /** One of the visitor's own pages. */
    const page = (
        href: string,
        icon: React.ComponentProps<typeof Icon>["name"],
        label: string
    ) => (
        <Link
            className="option"
            href={href}
            aria-current={
                sameRoute(router?.asPath, href) ? ("page" as const) : undefined
            }
            data-account-item
            onClick={() => finish()}
        >
            <Icon name={icon} />
            <span>{t(label)}</span>
        </Link>
    );
    /** Something it opens in its place. */
    const row = (
        icon: React.ComponentProps<typeof Icon>["name"],
        label: string,
        action: () => void
    ) => (
        <button
            type="button"
            className="option"
            data-account-item
            onClick={() => finish(action)}
        >
            <Icon name={icon} />
            <span>{t(label)}</span>
        </button>
    );

    return (
        <Sidebar
            title={t(editing ? "Edit profile" : "Your account")}
            onBack={editing && !startEditing ? done : undefined}
            onClose={onClose}
            overCheckout={!!checkout}
            id={id}
        >
            {editing ? (
                <section
                    id={`${id}-profile`}
                    className="inline-profile"
                    aria-label={t("Edit profile")}
                >
                    <Profile onDone={done} guestLabel={guestLabel} />
                </section>
            ) : (
                <Body ref={body}>
                    <div className="intro">
                        <ProfilePortrait src={photo} className="portrait" />
                        <span className="who">
                            <strong>{name}</strong>
                            {detail && <small>{detail}</small>}
                        </span>
                        {wallet && (
                            <button
                                type="button"
                                className="pencil"
                                ref={pencil}
                                aria-label={t("Edit profile")}
                                title={t("Edit profile")}
                                onClick={() => {
                                    amplitude_logAnalyticsEvent(
                                        "account_settings_opened"
                                    );
                                    setEditing(true);
                                }}
                            >
                                <Icon name="edit" size={17} />
                            </button>
                        )}
                    </div>
                    {wallet && (
                        <WalletCard
                            view={wallet}
                            manage={
                                checkout ? undefined : () => finish(onWallet)
                            }
                            pending={checkout?.item}
                            returnToCheckout={() => finish()}
                        />
                    )}
                    <nav aria-label={t("Your worlds")}>
                        <h3>{t("Your worlds")}</h3>
                        {page(MY_SPACES_HREF, "gallery", "My spaces")}
                        {page("/destinations", "globe", "My destinations")}
                        {/* Where games are hidden (GAMES_PREVIEW=0), so is this row. */}
                        {gamesPreviewEnabled() &&
                            page(MY_GAMES_HREF, "game", "My games")}
                        {row("people", "Friends", onFriends)}
                    </nav>
                    <section aria-labelledby={`${id}-settings`}>
                        <h3 id={`${id}-settings`}>{t("Account")}</h3>
                        {!wallet && row("user", "Edit profile", onEditProfile)}
                        {row("link", "Linked accounts", onConnections)}
                        <button
                            type="button"
                            className="option"
                            aria-expanded={languagesOpen}
                            aria-controls={`${id}-languages`}
                            onClick={() => setLanguagesOpen((open) => !open)}
                        >
                            <Icon name="language" />
                            <span>{t("Language")}</span>
                            <small lang={i18n}>{LANGUAGE_NAMES[i18n]}</small>
                        </button>
                        {languagesOpen && (
                            <div
                                id={`${id}-languages`}
                                className="languages"
                                role="group"
                                aria-label={t("Language")}
                            >
                                {SUPPORTED_LANGUAGES.map((language) => (
                                    <button
                                        key={language}
                                        type="button"
                                        className="option"
                                        aria-pressed={language === i18n}
                                        lang={language}
                                        onClick={() => {
                                            // Always store the choice, even when
                                            // it already shows (from ?lang= or
                                            // the browser), so it sticks.
                                            if (language !== i18n) {
                                                amplitude_logAnalyticsEvent(
                                                    "language_changed",
                                                    { from: i18n, to: language }
                                                );
                                            }
                                            switchI18n(language);
                                        }}
                                    >
                                        <span>{LANGUAGE_NAMES[language]}</span>
                                        {language === i18n && (
                                            <Icon name="check" size={16} />
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                        {row("signout", "Sign out", onSignOut)}
                    </section>
                </Body>
            )}
        </Sidebar>
    );
}

const Body = styled.div`
    ${sidebarRows}
    .who {
        display: grid;
        gap: 2px;
        min-width: 0;
        > * {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }
    strong {
        font-weight: ${base.font.weight.medium};
    }
    .who > strong {
        font-size: 17px;
        line-height: 1.4;
    }
    .who > small {
        color: var(--oc-muted);
        font-size: ${base.font.size.sm}px;
    }
    .pencil {
        display: grid;
        place-items: center;
        flex: none;
        width: 40px;
        height: 40px;
        /* Beside the name, not a gap away from it. */
        margin-left: -10px;
        padding: 0;
        border: 0;
        border-radius: var(--oc-radius-control);
        background: none;
        color: var(--oc-secondary);
        cursor: pointer;
        &:hover {
            background: var(--oc-hover);
            color: var(--oc-ink);
        }
    }
    /* The card has a frame of its own. */
    .intro:has(+ .account-wallet) {
        padding-bottom: 16px;
        border-bottom: 0;
    }
    .account-wallet {
        margin: 0;
    }
    nav {
        margin-top: 24px;
    }
    .languages {
        margin-left: 36px;
        .option {
            min-height: 40px;
            padding-block: 8px;
        }
        .option > span {
            flex: 1;
            width: auto;
            height: auto;
            font-weight: ${base.font.weight.regular};
        }
    }
`;
