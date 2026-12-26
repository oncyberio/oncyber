import { useContext, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { UserContext } from "@components/context/UserContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import {
    guestId,
    guestName,
    guestNumber,
    isGuestName,
} from "@utils/guestIdentity";

/** Home shows a public handle or the guest number already used in the lobby. */
export function useHomeName(enabled = true) {
    const { user, userData, isSignedIn } = useContext(UserContext);
    const { t } = useCyberTranslation();
    const username = userData?.username;
    const handle =
        typeof username === "string" ? username.trim().replace(/^@/, "") : "";
    // Old profiles sometimes carry a placeholder, email or wallet as their name.
    const named =
        enabled &&
        isSignedIn &&
        !!handle &&
        !/[@\s]|^0x[0-9a-f]{4}/i.test(handle) &&
        !isGuestName(handle) &&
        !["regulatory_tomato", user?.id, userData?.walletId].some(
            (value) => value?.toLowerCase() === handle.toLowerCase()
        );
    const [number, setNumber] = useState("…");
    useIsoLayoutEffect(() => {
        if (!enabled || named) return;
        // Read the current page's identity only after hydration. Older frames
        // may have an unnumbered ID, in which case use the browser's number.
        const name = guestName(guestId());
        setNumber(name.match(/#(\d+)$/)?.[1] ?? String(guestNumber()));
    }, [enabled, named]);
    return named ? handle : t("Guest#{number}", { number });
}
