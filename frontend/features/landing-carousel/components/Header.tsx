import {
    ReactNode,
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import Link from "@components/InAppLink";
import { nodeEnv } from "@env";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { commerceTokens } from "@styles/tokens/commerce";
import type { WalletActivity } from "@features/games/commerce/mainnet/WalletActivity";
import {
    ProfileTrigger,
    useCheckoutProfile,
} from "@features/games/commerce/mainnet/CheckoutProfile";
import dynamic from "next/dynamic";
import styled, { keyframes } from "styled-components";
import {
    nativePhoneControlsQuery,
    phoneHeaderLeft,
    phoneHeaderRight,
} from "@features/content-host/experienceChrome";
import { UserContext } from "@components/context/UserContext";
import CyberloopMark from "./CyberloopMark";
import Icon from "./Icon";
import AccountSidebar from "./AccountSidebar";
import {
    manageAtCounter,
    useAccountWallet,
} from "@features/games/commerce/accountWallet";
import ProfilePortrait from "@ui/components/ProfilePortrait";
import { blueAction, compactActionSizing } from "@styles/brand";
import { showError, showModal } from "@components/Dialogs";
import { amplitude_logAnalyticsEvent } from "@utils/analytics";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useHomeName } from "../console/useHomeName";

const ConnectModal = dynamic(() => import("@ui/components/ConnectWallet"), {
    ssr: false,
});

/** Fetches the sheet ahead of the press, so it opens at once. */
const warmSignIn = () =>
    void import("@ui/components/ConnectWallet/SignInSheet");

const WalletSettings = dynamic(
    () => import("@features/games/commerce/WalletSettings"),
    { ssr: false }
);

const FriendsPanel = dynamic(() => import("@features/social/FriendsPanel"), {
    ssr: false,
});

const AccountDashboard = dynamic(
    () => import("@components/modals/AccountDashboard"),
    { ssr: false }
);

// A repeatable ticket number for display only. It grants no access, can
// collide, and never goes into the profile, a payment or a room identifier.
function unnamedTicket(account: string) {
    const seed = "oncyber-display/" + account.toLowerCase();
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++)
        hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    return "NoName #" + String((hash >>> 0) % 10000).padStart(4, "0");
}

export default function Header({
    menu,
    search,
    immersive = false,
    walletActivity,
    onHome,
    onConnected,
    authRequest = 0,
    profileEditor,
    consolePortrait,
}: {
    menu: ReactNode;
    search: ReactNode;
    immersive?: boolean;
    walletActivity?: WalletActivity;
    onHome?: () => void;
    onConnected?: (
        userData: any,
        account: string,
        token: string
    ) => void | Promise<void>;
    /** Bump to open the sign-in modal from elsewhere (the / command menu). */
    authRequest?: number;
    /** When set, the wardrobe owns this sidebar. Return to the same draft. */
    profileEditor?: () => void;
    /** Fallback for guests and members without a saved profile picture. */
    consolePortrait?: string;
}) {
    const {
        user,
        userData,
        authenticated,
        isAnonymous,
        logout,
        walletConnection,
        isSignedIn,
    } = useContext(UserContext);
    const { t } = useCyberTranslation();
    const username = userData?.username?.replace(/^@/, "");

    const wallet = userData?.walletId || user?.id || "";
    const accountDetail =
        userData?.walletCustomName ||
        (userData?.type === "web2"
            ? t("My spaces")
            : wallet.length > 18
            ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}`
            : wallet);
    const [authOpen, setAuthOpen] = useState(false);
    const [openFor, setOpenFor] = useState<string>();
    const accountOpen = !!openFor && openFor === user?.id;
    function setAccountOpen(open: boolean) {
        setOpenFor(open ? user?.id : undefined);
    }
    const [friendsOpen, setFriendsOpen] = useState(false);
    const accountButton = useRef<HTMLButtonElement>(null);
    const openingFocus = useRef<"first" | "last">("first");
    const accountMenuId = useId();
    const accountButtonId = `${accountMenuId}-trigger`;
    const signedIn = !!(user?.id && authenticated && !isAnonymous);
    const homeName = useHomeName(!!consolePortrait);
    const homeLabel = consolePortrait && (
        <bdi className="home-name" title={signedIn ? homeName : undefined}>
            {homeName}
        </bdi>
    );

    const [managing, setManaging] = useState<string>();
    const preview = useAccountWallet(
        signedIn && isSignedIn ? String(user.id) : undefined,
        accountOpen
    );
    // This reported placeholder is presentation only. Do not hide other
    // underscored names or write a replacement to the profile.
    const guestLabel =
        nodeEnv.GAME_COMMERCE &&
        signedIn &&
        (!username || username.toLowerCase() === "regulatory_tomato");
    const accountName = guestLabel
        ? unnamedTicket(String(user.id))
        : username
        ? `@${username}`
        : t("My account");
    const summary = preview?.mainnet
        ? preview.amount ??
          (preview.spendable ? `${preview.spendable} ${t("available")}` : "")
        : preview?.amount
        ? `${t("Test")} ${preview.amount}`
        : "";
    const detail = preview?.address ?? accountDetail;
    const accountLabel = consolePortrait
        ? `${homeName} — ${t("Account menu")}`
        : `${accountName} — ${t("Account menu")}${
              summary ? ", " + summary + ", " + detail : ""
          }`;
    const checkout = useCheckoutProfile(
        immersive && signedIn && isSignedIn && preview?.mainnet
            ? String(user.id)
            : undefined
    );
    function closeAccountMenu() {
        setAccountOpen(false);
        accountButton.current?.focus();
    }

    useEffect(() => {
        setAccountOpen(false);
        setFriendsOpen(false);
        setManaging(undefined);
    }, [user?.id, signedIn]);

    useEffect(() => {
        if (authRequest > 0 && !signedIn) setAuthOpen(true);
    }, [authRequest]);

    function editProfile(defaultStep: "account" | "connections" = "account") {
        amplitude_logAnalyticsEvent("account_settings_opened");
        void showModal(<AccountDashboard defaultStep={defaultStep} />);
    }

    async function signOut() {
        closeAccountMenu();
        try {
            await logout();
        } catch {
            showError(t("Please try again."), t("Could not sign out"));
        }
    }
    return (
        <>
            <Container
                data-immersive={immersive || undefined}
                // Over a world, what it floats over keeps clear of it
                // (features/games/contract/safeArea).
                data-game-overlay={immersive ? "header" : undefined}
                data-game-overlay-edge={immersive ? "top" : undefined}
            >
                {!consolePortrait && (
                    <div className="browse-menu">{!immersive && menu}</div>
                )}
                <Link
                    href="/"
                    className="brand"
                    aria-label={t("Oncyber home")}
                    onClick={
                        onHome
                            ? (event) => {
                                  event.preventDefault();
                                  onHome();
                              }
                            : undefined
                    }
                >
                    {consolePortrait ? (
                        <img src="/brand/oncyber-original.svg" alt="" />
                    ) : (
                        <CyberloopMark scrollLinked />
                    )}
                    {!consolePortrait && (
                        <img
                            className="wordmark"
                            src="/brand/oncyber-wordmark-white.png"
                            alt="Oncyber"
                        />
                    )}
                </Link>
                {consolePortrait && <div className="browse-menu">{menu}</div>}
                <div
                    className="account-actions"
                    data-paid={walletActivity?.paid || undefined}
                    data-automatic={walletActivity?.automatic || undefined}
                >
                    {!immersive && search}
                    {signedIn ? (
                        <div
                            className="account-menu"
                            data-with-limit={
                                !!walletActivity?.limit || undefined
                            }
                        >
                            <button
                                type="button"
                                ref={accountButton}
                                id={accountButtonId}
                                className="account-profile"
                                data-wallet={
                                    (!consolePortrait && !!preview) || undefined
                                }
                                aria-label={accountLabel}
                                aria-haspopup="dialog"
                                aria-expanded={accountOpen}
                                aria-controls={accountMenuId}
                                onClick={() => {
                                    openingFocus.current = "first";
                                    setAccountOpen(!accountOpen);
                                }}
                                onKeyDown={(event) => {
                                    if (
                                        event.key === "ArrowDown" ||
                                        event.key === "ArrowUp"
                                    ) {
                                        event.preventDefault();
                                        openingFocus.current =
                                            event.key === "ArrowUp"
                                                ? "last"
                                                : "first";
                                        setAccountOpen(true);
                                    }
                                }}
                            >
                                {homeLabel || (
                                    <span
                                        className="account-copy"
                                        data-balance={!!summary || undefined}
                                        data-mainnet={
                                            (!!summary && preview?.mainnet) ||
                                            undefined
                                        }
                                    >
                                        <span className="account-name">
                                            {accountName}
                                        </span>
                                        <span className="account-detail">
                                            {preview?.amount &&
                                                walletActivity?.fee && (
                                                    <span
                                                        className="payment-fee"
                                                        aria-hidden="true"
                                                    >
                                                        {walletActivity.fee}
                                                        <span> fee</span>
                                                    </span>
                                                )}
                                            {summary && (
                                                <span
                                                    key={summary}
                                                    className="balance-amount"
                                                >
                                                    {immersive &&
                                                        preview?.mainnet &&
                                                        preview.amount && (
                                                            <Icon
                                                                name="wallet"
                                                                size={15}
                                                            />
                                                        )}
                                                    {preview?.spendable ? (
                                                        <>
                                                            {preview.spendable}
                                                            <span className="wallet-availability">
                                                                {" "}
                                                                {t("available")}
                                                            </span>
                                                        </>
                                                    ) : (
                                                        summary
                                                    )}
                                                </span>
                                            )}
                                            {(!summary ||
                                                !preview?.mainnet) && (
                                                <bdi>
                                                    {summary && " · "}
                                                    {detail}
                                                </bdi>
                                            )}
                                        </span>
                                    </span>
                                )}
                                <ProfilePortrait
                                    className="account-avatar"
                                    src={
                                        userData?.avatar?.trim() ||
                                        consolePortrait
                                    }
                                    deferFallback={!!consolePortrait}
                                />
                            </button>
                            {walletActivity?.limit}
                        </div>
                    ) : (
                        <button
                            className="sign-in"
                            aria-label={
                                consolePortrait
                                    ? `${homeName} — ${t("Sign in")}`
                                    : t("Sign in")
                            }
                            aria-haspopup="dialog"
                            aria-expanded={authOpen}
                            title={t("Sign in")}
                            onPointerEnter={warmSignIn}
                            onFocus={warmSignIn}
                            onClick={() => setAuthOpen(true)}
                        >
                            {homeLabel}
                            {consolePortrait ? (
                                <ProfilePortrait
                                    className="account-avatar"
                                    src={consolePortrait}
                                    deferFallback
                                />
                            ) : (
                                <span>
                                    {t("Sign in")}{" "}
                                    <span aria-hidden="true">→</span>
                                </span>
                            )}
                        </button>
                    )}
                    {walletActivity?.row}
                </div>
            </Container>
            {checkout && (
                <ProfileTrigger
                    slot={checkout}
                    profile={accountButton}
                    label={accountLabel}
                    controls={accountMenuId}
                    open={accountOpen}
                    onOpen={() => {
                        openingFocus.current = "first";
                        setAccountOpen(true);
                    }}
                />
            )}
            {signedIn && (accountOpen || profileEditor) && (
                <AccountSidebar
                    id={accountMenuId}
                    name={accountName}
                    detail={
                        preview &&
                        (userData?.type === "web2" ||
                            accountDetail.toLowerCase() ===
                                preview.address?.toLowerCase())
                            ? ""
                            : accountDetail
                    }
                    wallet={preview}
                    checkout={checkout}
                    guestLabel={guestLabel ? accountName : undefined}
                    onWallet={() => {
                        if (!manageAtCounter(String(user.id)))
                            setManaging(String(user.id));
                    }}
                    photo={userData?.avatar}
                    initialFocus={openingFocus.current}
                    startEditing={!!profileEditor}
                    onClose={profileEditor ?? (() => setAccountOpen(false))}
                    onEditProfile={() => editProfile()}
                    onConnections={() => editProfile("connections")}
                    onFriends={() => setFriendsOpen(true)}
                    onSignOut={signOut}
                />
            )}
            {signedIn && managing === String(user.id) && preview && (
                <WalletSettings
                    key={managing}
                    login={walletConnection}
                    account={managing}
                    onClose={() => {
                        setManaging(undefined);
                        accountButton.current?.focus();
                    }}
                />
            )}
            {signedIn && friendsOpen && (
                <FriendsPanel
                    key={user.id}
                    onClose={() => setFriendsOpen(false)}
                />
            )}
            {(authOpen || (profileEditor && !signedIn)) && (
                <ConnectModal
                    open
                    // The sidebar sends false on dismissal. After a successful
                    // connection it sends no value: keep the request until the
                    // account arrives and its profile form takes over.
                    toggle={(open) => {
                        if (!profileEditor) setAuthOpen(false);
                        else if (open === false) profileEditor();
                    }}
                    noShowClose={false}
                    fullScreenMobile={false}
                    // On the console the account opens beside the page,
                    // signed in or not.
                    sidebar={!!consolePortrait}
                    photo={consolePortrait}
                    skipRedirectToAccount={!!onConnected}
                    callbackAfterAuth={
                        onConnected
                            ? (token, account, _connection, { userData }) =>
                                  onConnected(userData, account, token)
                            : undefined
                    }
                />
            )}
        </>
    );
}

const revealFee = keyframes`
    from { opacity: 0; max-width: 0; margin-right: 0; }
    to { opacity: 1; max-width: 12ch; margin-right: var(--fee-gap); }
`;
const settle = keyframes`
    from { opacity: .6; transform: translateY(-25%); }
    to { opacity: 1; transform: none; }
`;
const lift = keyframes`
    40% { transform: translateY(-3px) scale(1.06); }
`;
const Container = styled.header`
    position: relative;
    z-index: 5;
    /* The tall header overlaps the grid's section switch below its
       controls; only the controls themselves take clicks. */
    pointer-events: none;
    > * {
        pointer-events: auto;
    }
    height: var(--landing-header-height, 106px);
    flex-shrink: 0;
    margin: 0 7%;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    .browse-menu {
        justify-self: start;
        min-width: 0;
    }
    .brand {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
    }
    .brand > img {
        width: 34px;
        height: 34px;
    }
    .brand > .wordmark {
        width: 108px;
        height: auto;
    }
    .account-actions {
        --portrait: ${lobby.control.size}px;
        --profile-gap: 14px;
        --receipt-time: ${commerceTokens.receiptMs -
        commerceTokens.paidHold -
        base.motion.standard}ms;
        &[data-automatic] {
            --receipt-time: ${commerceTokens.receiptMs}ms;
        }
        position: relative;
        display: flex;
        align-items: center;
        justify-self: end;
        gap: 24px;
    }
    .account-actions > button,
    .account-actions > a {
        color: var(--oc-secondary);
        font-size: 14px;
        padding: 10px 0;
        background: none;
        border: 0;
        cursor: pointer;
        white-space: nowrap;
    }
    .account-actions > button:hover,
    .account-actions > a:hover {
        color: var(--oc-ink);
    }
    .account-menu {
        position: relative;
    }
    .account-profile {
        display: flex;
        align-items: center;
        gap: var(--profile-gap);
        padding: 0;
        min-width: 0;
        color: var(--oc-ink);
        background: none;
        border: 0;
        border-radius: var(--oc-radius-control);
        cursor: pointer;
    }
    &[data-immersive] .account-profile[data-wallet] {
        position: relative;
        isolation: isolate;
        text-shadow: none;
    }
    /* Fade the scene from the top edge, like the chat history. The wash
       sits behind the entire group and never extends its hit area. */
    &[data-immersive] .account-profile[data-wallet]::before {
        content: "";
        position: absolute;
        inset: -56px -36px -100px -124px;
        z-index: -1;
        pointer-events: none;
        background: radial-gradient(
            ellipse 90% 91% at 77% 11%,
            ${lobby.glass.tint} 36%,
            ${lobby.glass.profileWash} 54%,
            ${lobby.glass.profileFade} 79%,
            transparent 100%
        );
        -webkit-mask-image: ${lobby.chat.scrimMask};
        mask-image: ${lobby.chat.scrimMask};
        -webkit-mask-size: 140% 100%;
        mask-size: 140% 100%;
    }
    &[data-immersive] .account-profile[data-wallet] .account-detail {
        color: ${lobby.color.controlInk};
    }
    .account-profile:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 5px;
    }
    .account-copy {
        display: flex;
        flex-direction: column;
        gap: 3px;
        text-align: right;
        min-width: 0;
        max-width: min(14vw, 180px);
    }
    .account-copy[data-balance] {
        max-width: min(25vw, 222px);
    }
    .balance-amount {
        font-variant-numeric: tabular-nums;
    }
    .balance-amount svg {
        vertical-align: -3px;
        margin-right: 4px;
    }
    [data-paid] .account-detail {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        overflow: visible;
    }
    .payment-fee {
        --fee-gap: ${base.radius.inset}px;
        margin-right: var(--fee-gap);
        overflow: hidden;
        color: ${lobby.color.noticeInk};
        font-size: ${base.font.size.xs}px;
        text-shadow: ${lobby.header.textShadow};
    }
    @media (prefers-reduced-motion: no-preference) {
        [data-paid] .balance-amount {
            animation: ${settle} calc(2 * var(--oc-standard)) var(--oc-ease)
                both;
        }
        /* Make room for the fee without snapping the allowance sideways. */
        .payment-fee {
            animation: ${revealFee} var(--oc-enter) var(--oc-ease) backwards,
                ${revealFee} var(--oc-enter) ease-in
                    calc(var(--receipt-time) - var(--oc-enter)) reverse forwards;
        }
        [data-paid] .account-avatar {
            animation: ${lift} calc(2 * var(--oc-standard)) var(--oc-ease);
        }
    }
    .account-name,
    .account-detail {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .account-name {
        font-size: 14px;
        line-height: 1.35;
    }
    .account-detail {
        font: 12px/1.35 var(--oc-mono);
        color: var(--oc-muted);
    }
    .account-avatar {
        display: block;
        width: var(--portrait);
        height: var(--portrait);
        flex-shrink: 0;
        border-radius: 50%;
    }
    /* One line beneath the name, with independent wallet and profile targets. */
    .account-menu[data-with-limit] {
        display: grid;
        grid-template-columns: minmax(max-content, 1fr) minmax(0, max-content) var(
                --portrait
            );
        grid-template-rows: auto auto;
        gap: 3px var(--profile-gap);
        max-width: calc(50vw - 106px);
        @media (max-width: 940px) {
            .account-detail {
                font-size: ${base.font.size.xs}px;
            }
        }
        .account-profile {
            grid-area: 1 / 1 / -1 / -1;
            display: grid;
            grid-template: subgrid / subgrid;
            gap: inherit;
        }
        .account-copy {
            display: contents;
        }
        .account-name {
            grid-area: 1 / 1 / 2 / 3;
            max-width: min(25vw, 222px);
            justify-self: end;
        }
        .account-detail {
            grid-area: 2 / 2;
        }
        .account-avatar {
            grid-area: 1 / -2 / -1 / -1;
        }
        [data-limit] {
            grid-area: 2 / 1;
            place-self: center end;
            z-index: 1;
            position: relative;
            font: ${base.font.size.xs}px / 1.35 var(--oc-mono);
        }
        [data-limit]::after {
            content: "";
            position: absolute;
            inset: -4px;
        }
        .balance-amount {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
    }
    @media (max-width: 940px) {
        .account-actions:has(.account-menu[data-with-limit]) {
            --profile-gap: ${base.radius.inset}px;
        }
        [data-paid] .account-detail {
            flex-wrap: wrap-reverse;
        }
        .payment-fee {
            --fee-gap: 4px;
        }
        .payment-fee span {
            display: none;
        }
    }
    .account-actions > .sign-in {
        ${compactActionSizing}
        ${blueAction}
        border: 0;
    }
    .sign-in svg {
        flex-shrink: 0;
    }
    @media (max-width: 700px) {
        height: var(--landing-header-height, 86px);
        margin: 0 20px;
        .brand > img {
            width: 30px;
            height: 30px;
        }
        .brand > .wordmark {
            display: none;
        }
        .brand > .cyberloop-mark {
            width: 44px;
            height: 44px;
        }
        .account-actions {
            --portrait: 34px;
            --profile-gap: ${base.radius.inset}px;
            gap: 16px;
        }
        .account-copy {
            display: none;
        }
        .account-copy[data-mainnet] {
            display: flex;
            max-width: min(31vw, 142px);
        }
        .account-copy[data-mainnet] .account-name {
            display: none;
        }
        .account-menu[data-with-limit] {
            max-width: calc(50vw - 36px);
            grid-template-rows: auto;
            .account-name {
                display: none;
            }
            .account-detail {
                grid-row: 1;
            }
            [data-limit] {
                grid-row: 1;
            }
        }
        .account-actions > button,
        .account-actions > a {
            font-size: 12px;
        }
    }
    @media (max-width: 580px) {
        .account-menu[data-with-limit] {
            max-width: calc(50vw - 20px);
            grid-template-columns: minmax(0, max-content) var(--portrait);
            grid-template-rows: auto auto;
            .account-detail {
                grid-column: 1;
            }
            [data-limit] {
                grid-row: 2;
            }
        }
    }
    @media (max-width: 360px) {
        .account-actions:has(.account-menu[data-with-limit]) {
            --profile-gap: 4px;
        }
        .account-menu[data-with-limit] {
            .account-detail,
            [data-limit] {
                font-size: ${base.font.size.micro}px;
            }
            svg {
                width: 14px;
            }
        }
    }
    @media (max-width: 420px) {
        .wallet-availability {
            display: block;
            font-size: 10px;
        }
    }
    /* Over the lobby or a space on a phone: slim gutters, so the row
       spreads to the edges (Rayan, 2026-12-04). */
    @media ${nativePhoneControlsQuery} {
        &[data-immersive] {
            margin: 0 ${phoneHeaderRight} 0 ${phoneHeaderLeft};
        }
    }
`;
