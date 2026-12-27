import React, {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import {
    closeOncyberMenu,
    oncyberMenuPage,
    openOncyberMenu,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { OnlyTheMenu } from "./onlyTheMenu";
import StartScreen from "./StartScreen";

// Each is a task of its own, on demand, in the site's one sidebar.
const InviteSidebar = dynamic(
    () => import("@features/party-ui/InviteSidebar"),
    { ssr: false }
);
const FriendsPanel = dynamic(() => import("@features/social/FriendsPanel"), {
    ssr: false,
});

const none = () => null;

/**
 * The Oncyber menu, over any game, any space, the lobby and Home: the Start
 * screen (./StartScreen) while it is open. Start (Options, Menu) opens it on
 * a controller, O on a keyboard, and the button in the top left corner for a
 * mouse or a finger. See docs/games/keys-focus.md.
 */
export default function OncyberMenu() {
    const page = useSyncExternalStore(
        subscribeControllerSettings,
        oncyberMenuPage,
        none
    );
    const inviting = page === "friends";
    /** Asked for from the chat: the sidebar alone, over the world itself. */
    const seen = useRef({ page, alone: false });
    if (seen.current.page !== page)
        seen.current = { page, alone: inviting && !seen.current.page };
    const { alone } = seen.current;
    /** One step further: their friends' codes, requests and privacy. */
    const [managing, setManaging] = useState(false);
    useEffect(() => {
        if (!inviting) setManaging(false);
    }, [inviting]);
    if (!page) return null;
    const back = () => (alone ? closeOncyberMenu() : openOncyberMenu("menu"));
    return (
        <>
            {alone ? (
                <OnlyTheMenu />
            ) : (
                <StartScreen page={page} covered={inviting} />
            )}
            {inviting &&
                (managing ? (
                    <FriendsPanel
                        onBack={() => setManaging(false)}
                        onClose={back}
                    />
                ) : (
                    <InviteSidebar
                        onFriends={() => setManaging(true)}
                        onClose={back}
                    />
                ))}
        </>
    );
}
