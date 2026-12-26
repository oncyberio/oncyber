import { createContext, useContext, useState, type ReactNode } from "react";
import type { FriendSuggestions } from "./useFriendSuggestions";

// Share suggested accounts and request state between the labeled lists
// in Chats and Party. The closed chat button only shows room participants.
const Friends = createContext<{
    suggestions: FriendSuggestions;
    authRequest: number;
    photo?: string;
    signIn(): void;
}>(null);

export function HomeFriends({
    suggestions,
    photo,
    close,
    children,
}: {
    suggestions: FriendSuggestions;
    photo?: string;
    close(): void;
    children: ReactNode;
}) {
    const [authRequest, request] = useState(0);
    const signIn = () => {
        close();
        request((n) => n + 1);
    };
    return (
        <Friends.Provider value={{ suggestions, photo, authRequest, signIn }}>
            {children}
        </Friends.Provider>
    );
}

export const useHomeFriends = () => useContext(Friends);
