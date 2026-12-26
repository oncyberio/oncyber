import { RefObject, useEffect, useRef, useState } from "react";
import { PadState, samplePad } from "./navigation";
import { padFamily, type PadFamily } from "../../../../games/runtime/src/pad";
import {
    controllers,
    useLocalPlayers,
} from "@features/local-players/LocalPlayers";

const controls =
    'a[href],button:enabled,input:enabled,textarea:enabled,[role="log"][tabindex="0"],[data-scrolls]';
const account = ".account-profile,.sign-in";
const selectedTile = '[data-tile][aria-pressed="true"]';

function available(el: HTMLElement) {
    return (
        !!el?.offsetWidth &&
        !el.closest("[inert], [data-home-chat]:not([data-open])") &&
        getComputedStyle(el).visibility !== "hidden"
    );
}

function visible(root: Element) {
    // The closed composer keeps its draft and a measurable width during exit.
    return Array.from(root.querySelectorAll<HTMLElement>(controls)).filter(
        available
    );
}

/** The dialog that takes the input. One that the browser put over the whole
 * page (`showModal`) is over a sidebar, whatever their order in the page. */
function frontDialog() {
    const open = Array.from(
        document.querySelectorAll<HTMLElement>(
            'dialog[open], [role="dialog"][aria-modal="true"]'
        )
    );
    const over = open.filter((dialog) => {
        try {
            return dialog.matches(":modal");
        } catch {
            return false;
        }
    });
    return over.at(-1) ?? open.at(-1);
}

/** Everyone on the stage and the +, from left to right as they stand. */
function stageSpots(root: HTMLElement) {
    return Array.from(root.querySelectorAll<HTMLElement>("[data-stage-spot]"))
        .filter(available)
        .sort(
            (a, b) =>
                a.getBoundingClientRect().left - b.getBoundingClientRect().left
        );
}

/** Follow the visual layout in panels, including wrapped rows on phones. */
function spatial(root: HTMLElement, active: HTMLElement, x: number, y: number) {
    const choices = visible(root);
    if (!choices.includes(active)) return choices[0];
    const center = (el: HTMLElement) => {
        const b = el.getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
    };
    const [a, b] = center(active);
    let best = Infinity;
    let next: HTMLElement;
    for (const el of choices) {
        const [c, d] = center(el);
        const ahead = (c - a) * x + (d - b) * y;
        const score = ahead + Math.abs((c - a) * y - (d - b) * x) * 2.6;
        if (ahead > 8 && score < best) {
            best = score;
            next = el;
        }
    }
    return next;
}

type Options = {
    paused?: boolean;
    /** On the way to the lobby: nothing here answers. */
    booting: boolean;
    editing: boolean;
    browsing: boolean;
    cycle: (delta: number) => void;
    move: (delta: number, keepFocus?: boolean) => void;
    launch: () => void;
    search: () => void;
    chat: () => void;
    party: () => void;
    details: () => void;
    back: () => void;
    sound: () => void;
};

function press(root: HTMLElement, opt: Options, key: string, pad: boolean) {
    const active = document.activeElement as HTMLElement;
    if (!active || document.hidden) return;
    if (opt.booting) return;
    const sendKey = () =>
        active.dispatchEvent(
            new KeyboardEvent("keydown", {
                key,
                bubbles: true,
                cancelable: true,
            })
        );
    const modal = frontDialog();
    // An account or sign-in sidebar may be over the wardrobe.
    if (opt.editing && (!modal || modal.hasAttribute("data-wardrobe"))) {
        if (pad && key === "/") {
            modal?.querySelector<HTMLElement>("[data-save]")?.click();
            return;
        }
        if (
            pad &&
            (key.startsWith("Arrow") ||
                ["Enter", "Escape", "q", "e"].includes(key))
        )
            sendKey();
        return;
    }
    const ownDialog = modal?.hasAttribute("data-console-dialog");
    if (!pad && modal && !ownDialog) return;
    // An invitation floats beside the page and leaves the page its keys.
    if (
        !modal &&
        active !== document.body &&
        !root.contains(active) &&
        !active.closest("[data-party-card]")
    )
        return;
    const input = active.matches(
        'input, textarea, select, [contenteditable="true"]'
    );
    if (
        input &&
        key !== "Escape" &&
        (key !== "ArrowDown" || modal?.dataset.consoleDialog !== "search") &&
        !pad
    )
        return;
    const x = Number(key === "ArrowRight") - Number(key === "ArrowLeft");
    const y = Number(key === "ArrowDown") - Number(key === "ArrowUp");
    const chat = !modal && active.closest("[data-home-chat]");
    if (pad && chat && (x || y || key === "Enter" || key === "Escape")) {
        // The chat answers what it answers on a keyboard. What it leaves
        // alone sends, presses, scrolls, or moves on along the footer.
        if (!sendKey()) return true;
        if (key === "Enter") {
            if (active instanceof HTMLInputElement)
                active.form?.requestSubmit();
            else active.click();
            return true;
        }
        if (y) {
            chat.querySelector('[role="log"]')?.scrollBy({ top: y * 56 });
            return true;
        }
    }
    const find = (selector: string) =>
        root.querySelector<HTMLElement>(selector);
    const focus = (el: HTMLElement) => {
        if (!el || active === el) return;
        el.focus({ preventScroll: el.matches("[data-tile]") });
        opt.sound();
    };
    const brief = !modal && active.closest('[data-machine="game-brief"]');
    if (brief && pad && key === "Enter" && active instanceof HTMLInputElement) {
        active.form?.requestSubmit();
        return true;
    }
    if ((modal || brief) && active.matches('[role="log"],[data-scrolls]')) {
        // Let browsers and screen readers scroll long text normally.
        if (!pad && (modal || y)) return;
        if (
            y &&
            (y < 0
                ? active.scrollTop > 0
                : active.scrollTop + active.clientHeight <
                  active.scrollHeight - 1)
        ) {
            active.scrollBy({ top: y * 56 });
            return true;
        }
    }
    if (modal) {
        const { consoleDialog } = modal.dataset;
        const search = consoleDialog === "search";
        if (pad && consoleDialog === "party") {
            if (key === "q" || key === "e") {
                opt.cycle(key === "e" ? 1 : -1);
                return true;
            }
            // The button that opened it closes it.
            if (key === "p") key = "Escape";
            else if (key === "t") {
                opt.chat();
                return true;
            }
        }
        // Search has nothing to look for in Details, so its button saves.
        if (consoleDialog === "details" && key === (pad ? "/" : "s")) {
            modal.querySelector<HTMLElement>("[data-save]")?.click();
            return true;
        }
        if (x || y) {
            focus(
                input && y > 0 && search
                    ? modal.querySelector(
                          '[data-search-filter][aria-pressed="true"]'
                      ) ?? modal.querySelector("[data-match]")
                    : spatial(modal, active, x, y)
            );
            return true;
        }
        if (!pad) return;
        if (key === "Enter") {
            if (input && search)
                modal.querySelector<HTMLElement>("[data-match]")?.click();
            else if (input && ownDialog) {
                const form = active.closest("form");
                focus(
                    form
                        ? form.querySelector('button[type="submit"]:enabled')
                        : modal.querySelector("form button:enabled")
                );
            } else if (modal.contains(active) && active.matches("button,a"))
                active.click();
            else focus(visible(modal)[0]);
        }
        if (key === "Escape") {
            if (!sendKey()) return;
            if (
                modal instanceof HTMLDialogElement &&
                modal.open &&
                modal.dispatchEvent(new Event("cancel", { cancelable: true }))
            )
                modal.close();
        }
        return;
    }
    const tile =
        active.matches("[data-tile],[data-slide]") ||
        active === document.body ||
        active.id === "worlds";
    if (key === "Enter") {
        if (opt.browsing && tile && !active.matches("[data-slide]"))
            opt.launch();
        else if (pad && active.matches("button,a")) active.click();
        else if (pad) focus(find("[data-content] button"));
        else return;
    } else if (x || y) {
        // What stands between the header and the tiles: the filters of the
        // galleries, or the seats of a game that has one free.
        const category = find('.gallery-options [aria-pressed="true"]');
        const seats = opt.browsing && find("[data-play-seats]");
        const currentTile = find(selectedTile) ?? find("[data-tile]");
        if (!pad && opt.browsing && x && active.closest("header nav")) {
            // Clicking a shelf tab leaves keyboard focus there. Its arrow
            // keys browse the shelf; Tab still reaches the other sections.
            opt.move(x, true);
        } else if (opt.browsing && tile) {
            if (x) opt.move(x);
            else {
                const track = currentTile?.closest("[data-expanded] .track");
                if (track) {
                    const tiles = Array.from(
                        track.querySelectorAll<HTMLElement>("[data-tile]")
                    );
                    const columns =
                        getComputedStyle(track).gridTemplateColumns.split(
                            " "
                        ).length;
                    const at = tiles.indexOf(currentTile);
                    const target = at + columns * y;
                    if (
                        tiles[target] ||
                        (y > 0 &&
                            Math.floor(at / columns) <
                                Math.floor((tiles.length - 1) / columns))
                    ) {
                        opt.move(Math.min(target, tiles.length - 1) - at);
                        return true;
                    }
                }
                focus(
                    y < 0
                        ? category || seats || find('nav [aria-pressed="true"]')
                        : find(".track .more") ?? find("[data-launch]")
                );
            }
        } else if (seats && active === seats) {
            // The floor + can be above the seats on a phone. Don't let a
            // closer tile or someone standing beside it win this direction.
            const invite = x > 0 && find("[data-console-invite]:enabled");
            focus(
                y < 0
                    ? find('nav [aria-pressed="true"]')
                    : y > 0
                    ? currentTile
                    : invite && available(invite)
                    ? invite
                    : spatial(root, active, x, y)
            );
        } else if (active.closest(".gallery-options")) {
            if (x) {
                const options = visible(active.closest(".gallery-options"));
                focus(options[options.indexOf(active) + x]);
            } else
                focus(
                    y < 0
                        ? find('nav [aria-pressed="true"]')
                        : currentTile ?? find(".track .more")
                );
        } else if (active.matches(".track .more")) {
            focus(
                y < 0 || x < 0 ? currentTile ?? category : find("[data-launch]")
            );
        } else if (opt.browsing && active.matches("[data-stage-spot]")) {
            // The floor + leads back to the seats while they have room.
            const spots = stageSpots(root);
            const next = spots[spots.indexOf(active) + x];
            focus(
                y
                    ? find(y < 0 ? account : "[data-launch]")
                    : x < 0 &&
                      active.matches("[data-console-invite]") &&
                      seats &&
                      available(seats)
                    ? seats
                    : next ?? (x < 0 ? currentTile : active)
            );
        } else if (x && active.closest("header,footer")) {
            const row = visible(active.closest("header,footer"));
            focus(row[row.indexOf(active) + x]);
        } else if (opt.browsing && y > 0 && active.matches(account))
            focus(find("[data-console-avatar]"));
        else if (
            opt.browsing &&
            ((y > 0 && active.closest("header")) ||
                (y < 0 && active.closest("footer")))
        )
            focus((y > 0 && (category || seats)) || (currentTile ?? category));
        else focus(spatial(root, active, x, y));
    } else if (key === "Escape") opt.back();
    else if (key === "/") opt.search();
    else if (key === "t") opt.chat();
    else if (key === "p") opt.party();
    else if (key === "Menu") find(account)?.click();
    else if (key === "e" || key === "q") opt.cycle(key === "e" ? 1 : -1);
    else if (!opt.browsing) return;
    else if (key === "i") opt.details();
    else if (key === "v") find("[data-console-avatar]")?.click();
    else return;
    return true;
}

/** One input loop across the stage, the avatar picker and modal controls. */
export default function useController(
    root: RefObject<HTMLElement>,
    options: Options
) {
    const latest = useRef(options);
    latest.current = options;
    const local = useRef<ReturnType<typeof useLocalPlayers>>(null);
    local.current = useLocalPlayers();
    const [connected, setConnected] = useState(false);
    const [family, setFamily] = useState<PadFamily>("generic");
    const lastFamily = useRef<PadFamily>("generic");
    // A hint can outlive a press. Only the pad dispatching this action
    // should feel it, including clicks forwarded to a focused button.
    const pressing = useRef<Gamepad>();
    const [input, setInput] = useState<"keyboard" | "controller" | "pointer">(
        "pointer"
    );
    const resuming = useRef(false);
    useEffect(() => {
        if (options.paused) {
            resuming.current = true;
            return;
        }
        let frame: number;
        let previous: PadState;
        let primary: number;
        const held = new Set<number>();
        // Existing pads on a refresh don't interrupt Home. A new connection
        // gets one offer, even if it wakes with no buttons pressed.
        const seen = new Set(controllers().map((p) => p.index));
        const pending = new Set<number>();
        const pointer = () => setInput("pointer");
        const keyboard = (event: KeyboardEvent) => {
            if (
                local.current?.active ||
                event.defaultPrevented ||
                event.isComposing ||
                event.altKey ||
                !root.current
            )
                return;
            let key =
                event.key.length === 1 ? event.key.toLowerCase() : event.key;
            if (event.ctrlKey || event.metaKey) {
                if (key !== "k") return;
                key = "/";
            }
            if (event.repeat && !key.startsWith("Arrow")) return;
            if (
                key === "Tab" &&
                !latest.current.booting &&
                !latest.current.editing &&
                (document.activeElement === document.body ||
                    root.current.contains(document.activeElement)) &&
                !document.querySelector('dialog[open], [aria-modal="true"]')
            )
                setInput("keyboard");
            if (press(root.current, latest.current, key, false)) {
                event.preventDefault();
                setInput("keyboard");
            }
        };
        function poll(now: number) {
            frame = requestAnimationFrame(poll);
            if (document.hidden || !root.current) return;
            const state = local.current;
            const pads = controllers();
            // A button held while leaving controller settings or the lobby
            // belongs to that screen until released.
            if (resuming.current) {
                if (pads.some((pad) => pad.buttons.some((b) => b?.pressed)))
                    return;
                resuming.current = false;
            }
            const pad = state
                ? pads.find((p) => p.index === state.host)
                : pads[0];
            // Labels follow the pad that actually drives Home, never a guest.
            const nextFamily = padFamily(pad?.id ?? "");
            if (nextFamily !== lastFamily.current) {
                lastFamily.current = nextFamily;
                setFamily(nextFamily);
            }
            for (const index of seen) {
                if (pads.some((p) => p.index === index)) continue;
                seen.delete(index);
                held.delete(index);
                pending.delete(index);
            }
            const opt = latest.current;
            for (const other of pads) {
                const index = other.index;
                if (!seen.has(index)) {
                    seen.add(index);
                    pending.add(index);
                }
                const down = !!other.buttons[0]?.pressed;
                const tapped = down && !held.has(index);
                if (down) held.add(index);
                else held.delete(index);
                if (!state || (!pending.has(index) && !tapped)) continue;
                if (!state.devices.includes(index)) continue;
                if (
                    other === pad ||
                    !state.nextSlot ||
                    state.active ||
                    state.session.players.some((p) => p.controller === index)
                ) {
                    pending.delete(index);
                    continue;
                }
                // Give reconnecting seats priority. Do not steal focus from
                // text entry, another setup, or a dialog such as Search.
                if (
                    opt.booting ||
                    opt.editing ||
                    !opt.browsing ||
                    state.session.players.some((p) => p.controller < 0) ||
                    document.activeElement?.matches(
                        'input,textarea,[contenteditable="true"]'
                    ) ||
                    document.querySelector(
                        'dialog[open]:not([data-console-dialog="party"]),[aria-modal="true"]:not([data-console-dialog="party"])'
                    )
                )
                    continue;
                pending.delete(index);
                state.open(index);
                return;
            }
            if (Boolean(previous) !== Boolean(pad)) {
                setConnected(!!pad);
                if (!pad)
                    setInput((mode) =>
                        mode === "controller" ? "pointer" : mode
                    );
            }
            if (!pad) {
                previous = undefined;
                return;
            }
            const sample = samplePad(
                pad,
                now,
                pad.index === primary ? previous : undefined
            );
            // A button used to expose a new Bluetooth pad must not also
            // activate a focused control or dismiss the pairing guide.
            const waking =
                !previous && document.querySelector("[data-controller-guide]");
            primary = pad.index;
            previous = sample;
            if (waking) return;
            if (!state?.active && sample.key) {
                setInput("controller");
                pressing.current = pad;
                try {
                    press(root.current, latest.current, sample.key, true);
                } finally {
                    pressing.current = undefined;
                }
            }
        }
        document.addEventListener("pointerdown", pointer, true);
        document.addEventListener("keydown", keyboard);
        if (navigator.getGamepads) frame = requestAnimationFrame(poll);
        return () => {
            document.removeEventListener("pointerdown", pointer, true);
            document.removeEventListener("keydown", keyboard);
            cancelAnimationFrame(frame);
        };
    }, [root, options.paused]);
    return {
        connected,
        pressing,
        family,
        hints: input === "controller",
        keyboard: input === "keyboard",
        setHints: (pad: boolean) => setInput(pad ? "controller" : "keyboard"),
    };
}
