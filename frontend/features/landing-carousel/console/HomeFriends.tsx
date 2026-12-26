import { createContext, useContext, useState, type ReactNode } from "react";
import type { FriendSuggestions } from "./useFriendSuggestions";

// The closed chat can show a suggestion before the visitor joins a room.
// Share its request state across the two panels without opening a connection.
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
