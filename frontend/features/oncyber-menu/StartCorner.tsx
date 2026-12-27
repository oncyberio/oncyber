import React from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { bendGlass } from "@features/content-host/clearGlass";
import Icon from "@features/landing-carousel/components/Icon";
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
 * The visitor, top right: their picture. Under the mouse, or reached by a
 * key or a controller, it opens out into a piece of glass with their name
 * and what they have. In the menu always; over a world where the place has
 * it (./onScreen). It opens the account's sidebar over what is there, the
 * menu or the world, and that is still there when the sidebar closes.
 */
export default function StartCorner({
    over,
}: {
    /** Over the world of this place, while the menu is closed. */
    over?: MenuPlace;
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
            aria-label={[signedIn ? t("Your account") : "", says, balance]
                .filter(Boolean)
                .join(", ")}
            aria-haspopup="dialog"
            onClick={() => {
                // The world has the keyboard again when the sidebar closes.
                if (over) backToWorld(over);
                accountButton()?.click();
            }}
        >
            <span className="glass" ref={bendGlass} aria-hidden="true" />
            {signedIn ? (
                <>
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
                    <ProfilePortrait className="portrait" src={photo} />
                </>
            ) : (
                <>
                    <Icon name="user" size={19} />
                    <strong>{says}</strong>
                </>
            )}
        </Corner>
    );
}
