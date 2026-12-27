import React from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { bendGlass } from "@features/content-host/clearGlass";
import Icon from "@features/landing-carousel/components/Icon";
import SummerIcon from "@features/landing-carousel/components/SummerIcon";
import { useAccountSummary } from "@features/landing-carousel/components/useAccountSummary";
import ProfilePortrait from "@ui/components/ProfilePortrait";
import { backToWorld, type MenuPlace } from "./menuPlace";
import { Corner } from "./startStyles";

/** The account's own button, or signing in, in the page's header. */
const ACCOUNT = ".account-profile, .sign-in";

/** The header keeps the account and everything that opens from it. */
const accountButton = () =>
    Array.from(document.querySelectorAll<HTMLElement>(ACCOUNT))
        .filter((one) => !one.closest('[inert], [aria-hidden="true"]'))
        .pop();

/**
 * The same guest sign-in or member portrait in Start and over the world.
 * A game that asks for the account can also show its balance on focus.
 */
export default function StartCorner({
    over,
    details = false,
}: {
    /** Over the world of this place, while the menu is closed. */
    over?: MenuPlace;
    details?: boolean;
}) {
    const { t } = useCyberTranslation();
    const { signedIn, name, photo, balance } = useAccountSummary();
    const says = signedIn ? name : t("Sign in");
    return (
        <Corner
            type="button"
            data-start-account=""
            // Signing in is something to do, and stays in words.
            data-guest={!signedIn || undefined}
            aria-label={[
                signedIn ? t("Your account") : "",
                says,
                details && balance,
            ]
                .filter(Boolean)
                .join(", ")}
            aria-haspopup="dialog"
            onClick={() => {
                // The world has the keyboard again when the sidebar closes.
                if (over) backToWorld(over);
                accountButton()?.click();
            }}
        >
            {(!signedIn || details) && (
                <span className="glass" ref={bendGlass} aria-hidden="true" />
            )}
            {signedIn ? (
                <>
                    {details && (
                        <span className="says">
                            <span>
                                <span>
                                    <strong>{says}</strong>
                                    {balance && (
                                        <small>
                                            <Icon name="wallet" size={14} />
                                            {balance}
                                        </small>
                                    )}
                                </span>
                            </span>
                        </span>
                    )}
                    <ProfilePortrait className="portrait" src={photo} />
                </>
            ) : (
                <>
                    <SummerIcon size={23} />
                    <strong>{says}</strong>
                </>
            )}
        </Corner>
    );
}
