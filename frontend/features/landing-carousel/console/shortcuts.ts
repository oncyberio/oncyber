/**
 * Every shortcut of the console home in one place: useController.ts acts on
 * them, Hint.tsx draws them beside what they do, and Controls lists them.
 */
export interface Shortcut {
    /** Its name in the list of controls. */
    label: string;
    /** The key, or two of them with " / " between. */
    key: string;
    /** What a small keycap says, where the key's name is long. */
    cap?: string;
    /** The buttons, by their names in the game runtime (`pad.ts`). */
    buttons: readonly string[];
}

const table = {
    browse: { label: "Browse", key: "← / →", buttons: ["Left stick"] },
    select: {
        label: "Select",
        key: "Enter",
        cap: "↵",
        buttons: ["button-a"],
    },
    back: { label: "Back", key: "Esc", buttons: ["button-b"] },
    details: { label: "Details", key: "I", buttons: ["button-x"] },
    save: { label: "Save, in Details", key: "S", buttons: ["button-y"] },
    search: { label: "Search", key: "/", buttons: ["button-y"] },
    sections: {
        label: "Switch sections",
        key: "Q / E",
        buttons: ["left-bumper", "right-bumper"],
    },
    party: { label: "Party", key: "P", buttons: ["button-select"] },
    chat: { label: "Chat", key: "T", buttons: ["left-stick-press"] },
    avatar: { label: "Avatar", key: "V", buttons: ["right-stick-press"] },
} satisfies Record<string, Shortcut>;

export type ShortcutName = keyof typeof table;
export const shortcuts: Record<ShortcutName, Shortcut> = table;
