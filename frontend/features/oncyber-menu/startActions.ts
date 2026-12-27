import type { OncyberMenuPage } from "@features/controller/controllerStore";
import type { PartyLine } from "@features/party/partyLine";
import type { MenuPlace } from "./menuPlace";
import type { Part } from "./onScreen";

/**
 * What the Start screen offers, from what a place says of itself
 * (menuPlace.ts) and the visitor's party: the big words on the left and the
 * tools along the bottom. No component and no page in here, so what is
 * offered where can be read and tested on its own.
 */

/** Opens at the right of the words. Friends have a sidebar of their own. */
export type StartPage = Exclude<OncyberMenuPage, "menu" | "friends">;

/**
 * The key and the button that press something while it is on screen. It
 * draws them, says them and answers them from this one place, so nothing
 * can name a shortcut that does nothing.
 */
export interface MenuKeys {
    keyboard?: string;
    pad?: string;
}

export interface StartWord {
    /** The same while its label changes, so the choice stays where it was. */
    id: string;
    label: string;
    /** A few quiet words beside it. */
    note?: string;
    /** What waits behind it, such as invites. */
    count?: number;
    /** The people in the party stand beside it. */
    faces?: boolean;
    keys?: MenuKeys;
    /** What it opens, if anything. */
    page?: Exclude<OncyberMenuPage, "menu">;
    /** It has an address of its own. */
    href?: string;
    run(): void;
}

export interface StartTool {
    id: string;
    label: string;
    /** One of the site's line icons, else the picture its button has. */
    icon: string;
    keys?: MenuKeys;
    count?: number | string;
    /** A switch: whether it is on. The menu stays. */
    on?: boolean;
    /** It stays on the screen of this place. */
    pinned?: boolean;
    disabled?: boolean;
    page?: StartPage;
    run(): void;
}

export interface StartDeps {
    place: MenuPlace | null;
    line: PartyLine | null;
    /** The way back from here is the lobby. */
    lobby: boolean;
    /** The page knows who is here (./crowd). */
    crowd: boolean;
    /** Whether a part stays on the screen here (./Pin). */
    pinned(part: Part): boolean;
    /** The page's sound is on. */
    sound: boolean;
    toggleSound(): void;
    go(page: Exclude<OncyberMenuPage, "menu">): void;
    close(): void;
    /** The menu gives way to what `then` opens. */
    onLeave(then: () => void): void;
    travel(href: string): void;
    toHome(): void;
}

/** Not one that asks for another tab, a window or a download. */
export const plainClick = (
    event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey" | "altKey">
) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** More than these would leave the big words small. */
const MOST_WORDS = 6;

const tool = (place: MenuPlace | null, id: string) =>
    place?.tools?.find((one) => one.id === id && !one.concealed);

/** The big actions, the one most people come for first. */
export function startWords({
    place,
    line,
    lobby,
    go,
    close,
    onLeave,
    travel,
    toHome,
}: StartDeps): StartWord[] {
    const play = line?.view?.play;
    // A game can offer a guide that knows about its moves and bindings.
    // Older sports builds offered the same action under "tricks".
    const guide = place?.game
        ? place.rows?.find(
              ({ id, label }) =>
                  id === "controls" ||
                  (id === "tricks" &&
                      /^(Tricks|Moves) and controls$/.test(label))
          )
        : undefined;
    const avatar = tool(place, "avatar");
    const admin = tool(place, "admin");
    // Off the map (docs, a profile) Home is still the way back.
    const leave = place ? place.leave : toHome;
    // A match can end without leaving its world. Name the other exit by
    // its destination when both actions are offered on the same screen.
    const matchExit =
        place?.game && place.rows?.some((row) => row.id === "leave");
    const destination = lobby
        ? "Back to lobby"
        : !place || matchExit
        ? "Back to Home"
        : "Leave";
    const party: Pick<StartWord, "label" | "page" | "faces"> = line?.view
        ? { label: "Party", page: "party", faces: true }
        : { label: line ? "Invite friends" : "Friends", page: "friends" };
    const words: (StartWord | false | undefined)[] = [
        play &&
            !play.joined && {
                id: "join",
                label: "Join your party",
                note: play.destination.title,
                href: play.href,
                run: () => onLeave(() => travel(play.href)),
            },
        {
            id: "resume",
            // Home has nothing to come back to: it is what is behind.
            label: place?.home ? "Home" : "Resume",
            keys: { keyboard: "Escape", pad: "button-start" },
            run: close,
        },
        {
            id: "party",
            ...party,
            count: line?.invites.length || undefined,
            // The same two that open the party on Home.
            keys: { keyboard: "P", pad: "button-select" },
            run: () => go(party.page),
        },
        // What the game offers right now: stop looking, a rematch.
        ...(place?.rows ?? [])
            .filter((row) => row !== guide)
            .map(({ id, label, run }) => ({
                id: `row:${id}`,
                label:
                    matchExit && id === "leave" && label === "Leave the game"
                        ? "Leave the match"
                        : label,
                run: () => {
                    run();
                    close();
                },
            })),
        {
            id: "controls",
            label: "Controls",
            page: guide ? undefined : "controls",
            keys: { keyboard: "C" },
            run: () => {
                if (!guide) return go("controls");
                guide.run();
                close();
            },
        },
        place?.about && {
            id: "about",
            label: "About this place",
            run: () => onLeave(place.about),
        },
        avatar && {
            id: "avatar",
            label: "Change avatar",
            run: () => onLeave(avatar.onClick),
        },
        admin && {
            id: "admin",
            label: "Admin controls",
            run: () => onLeave(admin.onClick),
        },
        leave && {
            id: "leave",
            label: place?.leaveLabel ?? destination,
            keys: { keyboard: "H" },
            run: () => onLeave(leave),
        },
    ];
    const all = words.filter(Boolean) as StartWord[];
    // These two come back as tools. What a game asks is never dropped.
    for (const id of ["avatar", "about"])
        if (all.length > MOST_WORDS)
            all.splice(0, all.length, ...all.filter((one) => one.id !== id));
    return all;
}

/** Said elsewhere on this screen, or nothing to press in a menu. */
const apart = (id: string) => APART.includes(id) || id.endsWith("-shown");
const APART: readonly string[] = [
    "chat",
    "people",
    "emotes",
    "voice",
    "sound",
    "search",
    "settings",
    "controls",
    // The balance and the wallet are behind the picture, top right.
    "game-wallet",
];
/** One word, and a line icon, for the tools places have most. */
const SHORT: Record<string, Partial<Pick<StartTool, "label" | "icon">>> = {
    avatar: { label: "Avatar", icon: "user" },
    ai: { label: "Build", icon: "wand" },
    more: { label: "More", icon: "more" },
};
const ICONS: Record<string, string> = {
    easel: "easel",
    lock: "lock",
    permissions: "lock",
    "refresh-cw": "refresh",
    reload: "refresh",
    grid: "grid",
};

/** Whether this place has anything of its own to set. */
export const canSet = (place: MenuPlace | null) =>
    !!(
        place?.settings?.items.length ||
        place?.settingsRows?.length ||
        tool(place, "settings")
    );

/**
 * Along the bottom: first what there is to do with the people here, beside
 * the chat, then everything else.
 */
export function startTools(
    { place, crowd, pinned, go, onLeave, sound, toggleSound }: StartDeps,
    words: readonly StartWord[]
): StartTool[] {
    const tools: StartTool[] = [];
    const people = tool(place, "people");
    if (people)
        tools.push({
            id: "people",
            label: "People",
            icon: "people",
            count: people.badge,
            pinned: pinned("people"),
            // Behind a frame, the world has the names and its own panel.
            ...(crowd
                ? { page: "people", run: () => go("people") }
                : { run: () => onLeave(people.onClick) }),
        });
    const emotes = tool(place, "emotes");
    if (emotes)
        tools.push({
            id: "emotes",
            label: "Emotes",
            icon: "smile",
            pinned: pinned("emotes"),
            disabled: emotes.disabled,
            // Seen on the visitor's own avatar, in the world.
            run: () => onLeave(emotes.onClick),
        });
    const said = tool(place, "sound");
    if (place?.sound)
        tools.push({
            id: "sound",
            label: sound ? "Sound" : "Sound off",
            icon: sound ? "sound" : "muted",
            keys: { keyboard: "M" },
            on: sound,
            run: toggleSound,
        });
    else if (said)
        tools.push({
            id: "sound",
            label: said.label,
            icon: said.active ? "muted" : "sound",
            disabled: said.disabled,
            run: said.onClick,
        });
    if (canSet(place))
        tools.push({
            id: "settings",
            label: "Settings",
            icon: "settings",
            keys: { keyboard: "S", pad: "button-y" },
            pinned: pinned("settings"),
            page: "settings",
            run: () => go("settings"),
        });
    const spoken = new Set(words.map(({ id }) => id));
    if (place?.about && !spoken.has("about"))
        tools.push({
            id: "about",
            label: "About",
            icon: "help",
            run: () => onLeave(place.about),
        });
    for (const one of place?.tools ?? [])
        if (!one.concealed && !apart(one.id) && !spoken.has(one.id))
            tools.push({
                id: one.id,
                label: one.label,
                icon: ICONS[one.icon] ?? one.icon ?? "more",
                ...SHORT[one.id],
                count: one.badge,
                disabled: one.disabled,
                run: () => onLeave(one.onClick),
            });
    // The drawer of everything else stays last.
    return tools.sort(
        (a, b) => Number(a.id === "more") - Number(b.id === "more")
    );
}
