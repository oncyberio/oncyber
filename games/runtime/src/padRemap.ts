import {
    activePad,
    buttonLabel,
    currentFamily,
    onDeviceChange,
    readPadState,
    type PadFamily,
    type PadReading,
} from "./pad.ts";
import { padGlyph } from "./padGlyphs.ts";
import {
    padButtonNow,
    padLayout,
    rowOn,
    sameLayout,
    swapButtons,
    type PadGroup,
    type PadLayout,
    type PadMap,
    type PadRow,
} from "./padLayout.ts";
import { padLink } from "./padLink.ts";
import { padDirection, type Direction } from "./padMenu.ts";
import { rumble } from "./rumble.ts";

/**
 * The screen where a player changes the buttons of a controller: pick a
 * row, pick another, and the two swap. By controller, mouse, finger or
 * keyboard, with the names of the controller connected. Oncyber's page
 * draws it for every game from its Controller panel, so most games need
 * nothing here; `openPadRemap()` opens it from a game's own menu. See
 * docs/games/controllers.md.
 *
 * Its look comes from custom properties on the element, each with a plain
 * default: `--remap-shade`, `--remap-ink`, `--remap-soft`, `--remap-line`,
 * `--remap-hover`, `--remap-chosen`, `--remap-chosen-ink`, `--remap-font`,
 * `--remap-radius`.
 */
export interface PadRemapOptions {
    map: PadMap;
    layout?: PadLayout;
    /** After each swap. */
    onChange(layout: PadLayout): void;
    /** Closed by the player, once. */
    onClose?(): void;
    /** Under the title: the game's name. */
    name?: string;
    className?: string;
}

const escapeText = (text: string) =>
    text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ------------------------------------------------------------- the drawing

/** A button's own picture, placed inside the drawing of the controller. */
function placed(name: string, family: PadFamily, x: number, y: number) {
    const svg = padGlyph(name, family, { exact: true });
    const width = Number(/viewBox="0 0 ([\d.]+)/.exec(svg)?.[1] ?? 24);
    const h = 28,
        w = (width / 24) * h;
    const at = `x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}"`;
    const back =
        width === 24
            ? `<circle class="back" cx="${x}" cy="${y}" r="13"/>`
            : `<rect class="back" x="${x - w / 2 + 1.6}" y="${
                  y - h / 2 + 2.8
              }" width="${w - 3.2}" height="22.4" rx="8"/>`;
    return `<g data-pad-button="${name}">${back}${svg.replace(
        /width="[^"]*" height="1em" role="img" aria-label="[^"]*"/,
        at
    )}</g>`;
}
const ARMS: Record<string, string> = {
    "dpad-up": "M-8-9V-24a3 3 0 0 1 3-3H5a3 3 0 0 1 3 3V-9L0-1z",
    "dpad-down": "M-8 9V24a3 3 0 0 0 3 3H5a3 3 0 0 0 3-3V9L0 1z",
    "dpad-left": "M-9-8H-24a3 3 0 0 0-3 3V5a3 3 0 0 0 3 3H-9L-1 0z",
    "dpad-right": "M9-8H24a3 3 0 0 1 3 3V5a3 3 0 0 1-3 3H9L1 0z",
};

/** The controller in hand, from the front, its shoulder buttons above it. */
export function padPicture(family: PadFamily): string {
    const sony = family === "playstation";
    const high = [122, 152],
        low = [178, 196];
    const [stickX, stickY] = sony ? low : high;
    const [armsX, armsY] = sony ? high : low;
    const stick = (name: string, x: number, y: number) =>
        `<g data-pad-button="${name}"><circle class="back" cx="${x}" cy="${y}" r="22"/><circle cx="${x}" cy="${y}" r="22"/><circle cx="${x}" cy="${y}" r="15" stroke-opacity=".5"/><text x="${x}" y="${y}" dy=".36em">${escapeText(
            sony ? buttonLabel(name, family, { exact: true }) : name[0]
        ).toUpperCase()}</text></g>`;
    const arms = Object.entries(ARMS)
        .map(
            ([name, d]) =>
                `<g data-pad-button="${name}" transform="translate(${armsX} ${armsY})"><path class="back" d="${d}"/><path d="${d}"/></g>`
        )
        .join("");
    const put = (name: string, x: number, y: number) =>
        placed(name, family, x, y);
    return `<svg viewBox="0 0 460 312" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
<path class="body" d="M118 98C150 86 310 86 342 98c50 2 74 54 88 134 7 44-12 70-40 66-26-4-42-34-62-56-6-7-14-10-24-10H156c-10 0-18 3-24 10-20 22-36 52-62 56-28 4-47-22-40-66 14-80 38-132 88-134z"/>
${
    sony
        ? '<rect class="body" x="194" y="106" width="72" height="44" rx="9"/>'
        : '<circle class="body" cx="230" cy="118" r="11"/>'
}
${put("left-trigger", 116, 24)}${put("left-bumper", 116, 62)}
${put("right-trigger", 344, 24)}${put("right-bumper", 344, 62)}
${put("button-select", sony ? 174 : 196, sony ? 116 : 146)}
${put("button-start", sony ? 286 : 264, sony ? 116 : 146)}
${put("button-y", 338, 122)}${put("button-x", 308, 152)}
${put("button-b", 368, 152)}${put("button-a", 338, 182)}
${stick("left-stick-press", stickX, stickY)}${stick(
        "right-stick-press",
        282,
        196
    )}${arms}</svg>`;
}

// -------------------------------------------------------------- the screen

const STYLE = `
:host{position:fixed;inset:0;z-index:2147483600;display:block;color:var(--remap-ink,#fff);
  font:400 15px/20px var(--remap-font,system-ui,sans-serif);-webkit-tap-highlight-color:transparent}
*{box-sizing:border-box}
.shade{position:absolute;inset:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;padding:24px;
  background:var(--remap-shade,rgba(16,16,15,.94))}
.panel{width:min(980px,100%);height:min(640px,100%);display:grid;outline:0;
  grid-template:auto minmax(0,1fr) auto/minmax(0,420px) minmax(0,1fr);gap:16px 56px}
header{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:16px}
h2{margin:0;font-size:24px;line-height:30px;font-weight:500}
header p{margin:2px 0 0;color:var(--remap-soft,rgba(255,255,255,.62))}
button{appearance:none;border:0;margin:0;background:none;color:inherit;font:inherit;cursor:pointer}
.done{height:40px;padding:0 20px;border-radius:999px;background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e);font-weight:500}
.side{display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px;min-height:0}
.tabs{display:flex;gap:4px}
.tabs:empty{display:none}
.tabs button{padding:8px 14px;border-radius:999px;color:var(--remap-soft,rgba(255,255,255,.62))}
.tabs button[aria-selected=true]{background:var(--remap-hover,rgba(255,255,255,.12));color:inherit}
.list{overflow:auto;min-height:0;margin:0 -6px;padding:0 6px 6px;overscroll-behavior:contain;scrollbar-width:thin;
  scrollbar-color:var(--remap-line,rgba(255,255,255,.18)) transparent}
.row{width:100%;min-height:46px;display:flex;align-items:center;gap:12px;padding:6px 14px 6px 10px;text-align:left;
  border-radius:var(--remap-radius,12px)}
.row+.row{margin-top:2px}
.row .key{flex:0 0 58px;display:grid;place-items:center;font-size:27px;line-height:1}
.row .what{flex:1;min-width:0;overflow-wrap:anywhere}
.row small{flex:none;font-size:13px;opacity:.62}
.row em{display:block;font-style:normal;font-size:13px;line-height:18px;opacity:.62}
.row em svg{font-size:17px;vertical-align:-3.5px;margin:0 1px}
.row[data-fixed] .what,.row[data-fixed] .key,.row.free .what,.row.free .key{opacity:.55}
@media(hover:hover){.row:hover{background:var(--remap-hover,rgba(255,255,255,.12))}}
.row[data-at]{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e)}
.row[data-at].free .what,.row[data-at].free .key,.row[data-at][data-fixed] .what,.row[data-at][data-fixed] .key{opacity:.75}
.row[data-picked]{box-shadow:inset 0 0 0 2px var(--remap-chosen,#fff)}
.row[data-picked]:not([data-at]){background:var(--remap-hover,rgba(255,255,255,.12))}
.row[data-moved] .key{animation:moved 320ms ease-out}
.kind{margin:14px 10px 6px;font-size:13px;color:var(--remap-soft,rgba(255,255,255,.62))}
.preset{display:flex;align-items:center;border-radius:var(--remap-radius,12px);border:1px solid var(--remap-line,rgba(255,255,255,.18));height:46px}
.preset span{flex:1;padding-left:16px}
.preset b{min-width:92px;text-align:center;font-weight:500}
.preset button{width:44px;height:44px;font-size:20px;line-height:1}
.preset[data-at]{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e)}
.pad{display:grid;grid-template-rows:minmax(0,auto) auto;align-content:center;justify-items:center;gap:20px;min-height:0;min-width:0}
.drawing{width:100%;min-height:0;display:grid;justify-items:center}
.pad svg{display:block;width:100%;max-height:100%;overflow:visible}
.drawing>svg{max-width:500px;max-height:min(420px,54vh)}
.drawing svg svg{width:auto;max-height:none}
.pad .body{stroke:var(--remap-line,rgba(255,255,255,.28));fill:var(--remap-hover,rgba(255,255,255,.04));fill-opacity:.35}
.pad .back{stroke:none;fill:transparent}
.pad text{font:600 12px var(--remap-font,system-ui,sans-serif);text-anchor:middle;fill:currentColor;stroke:none}
.pad [data-pad-button]{opacity:.42;transition:opacity 120ms}
.pad [data-used]{opacity:1}
.pad [data-down]{opacity:1}.pad [data-down] .back{fill:var(--remap-hover,rgba(255,255,255,.3))}
.pad [data-on]{opacity:1;color:var(--remap-chosen-ink,#0c0c0e)}
.pad [data-on] .back{fill:var(--remap-chosen,#fff)}
.pad [data-picked]{opacity:1}.pad [data-picked] .back{stroke:var(--remap-chosen,#fff);stroke-width:3}
.says{min-height:44px;text-align:center}
.says strong{display:block;font-weight:500}
.says span{color:var(--remap-soft,rgba(255,255,255,.62))}
footer{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px 22px;min-height:24px;color:var(--remap-soft,rgba(255,255,255,.62))}
footer span{display:inline-flex;align-items:center;gap:7px}
footer svg{font-size:22px;color:var(--remap-ink,#fff)}
button:focus-visible{outline:2px solid var(--remap-chosen,#fff);outline-offset:2px}
@keyframes moved{from{transform:scale(.55);opacity:0}}
@media(max-width:760px){
  .shade{padding:16px}
  .panel{height:100%;grid-template:auto auto minmax(0,1fr) auto/minmax(0,1fr);gap:12px}
  .pad{grid-row:2;gap:4px}.drawing>svg{height:min(26vh,220px)}.says{min-height:40px}
}
@media(max-height:480px) and (min-width:761px),(max-height:480px) and (orientation:landscape){
  .shade{padding:10px 16px}.panel{gap:8px 24px;grid-template:auto minmax(0,1fr) auto/minmax(0,1.1fr) minmax(0,1fr);height:100%}
  h2{font-size:18px;line-height:22px}header p{display:none}.pad{grid-row:auto;gap:4px}.drawing>svg{height:auto;max-height:48vh}
}
@media(prefers-reduced-motion:reduce){.row[data-moved] .key{animation:none}.pad [data-pad-button]{transition:none}}
`;

export interface PadRemap {
    element: HTMLElement;
    /** Closes it as the player would. */
    close(): void;
    /** Takes it away without telling `onClose`. */
    dispose(): void;
}

export function createPadRemap(
    parent: HTMLElement,
    options: PadRemapOptions
): PadRemap {
    const doc = parent.ownerDocument;
    const { map } = options;
    let layout = options.layout ?? {};
    // A preset that moves nothing is the game's name for its own layout.
    const presets = [
        ...(map.presets.some((one) => sameLayout(one.layout, {}))
            ? []
            : [{ label: "Default", layout: {} }]),
        ...map.presets,
    ];
    const presetNow = () =>
        presets.findIndex((one) => sameLayout(one.layout, layout));
    /** The player's own, kept while they look at the others. */
    let custom = presetNow() < 0 ? layout : null;

    let page = 0;
    /** 0 is the layout line, then the rows, then the free buttons. */
    let at = 1;
    let picked = -1;
    let says = "";
    let alive = true;

    const host = doc.createElement("div");
    host.className = `oncyber-pad-remap ${options.className ?? ""}`.trim();
    host.setAttribute("data-pad-remap", "");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style><div class="shade"><div class="panel" role="dialog" aria-modal="true" aria-label="Controller buttons" tabindex="-1">
<header><div><h2>Controller buttons</h2><p></p></div><button type="button" class="done">Done</button></header>
<div class="side"><div class="tabs" role="tablist"></div><div class="preset"><span>Layout</span><button type="button" aria-label="Previous layout">‹</button><b aria-live="polite"></b><button type="button" aria-label="Next layout">›</button></div><div class="list"></div></div>
<div class="pad"><div class="drawing"></div><div class="says" role="status"><strong></strong><span></span></div></div>
<footer></footer></div></div>`;
    const find = <T extends Element = HTMLElement>(selector: string) =>
        root.querySelector(selector) as T;
    const panel = find(".panel"),
        tabs = find(".tabs"),
        preset = find(".preset"),
        list = find(".list"),
        drawing = find(".drawing"),
        foot = find("footer");
    find("header p").textContent = options.name ?? "";

    const group = (): PadGroup => map.groups[page];
    const rows = () => [
        ...group().rows,
        ...group().free.map((button): PadRow => ({ button, label: "" })),
    ];
    const nowOf = (index: number) => nowFor(rows()[index - 1]);
    const nowFor = (row: PadRow) =>
        row.fixed ? row.button : padButtonNow(row.button, group().id, layout);
    const nameOf = (button: string) =>
        buttonLabel(button, currentFamily(), { exact: true });

    function draw(moved: string[] = []) {
        const family = currentFamily();
        const all = rows();
        tabs.replaceChildren(
            ...(map.groups.length > 1 ? map.groups : []).map((one, index) => {
                const tab = doc.createElement("button");
                tab.type = "button";
                tab.setAttribute("role", "tab");
                tab.setAttribute("aria-selected", String(index === page));
                tab.tabIndex = -1;
                tab.textContent = one.label;
                tab.onclick = () => turn(index);
                return tab;
            })
        );
        const chosen = presetNow();
        preset.toggleAttribute("data-at", at === 0);
        find(".preset b").textContent = presets[chosen]?.label ?? "Custom";
        const from = list.scrollTop;
        list.replaceChildren();
        all.forEach((row, i) => {
            const index = i + 1,
                button = nowOf(index);
            if (index === group().rows.length + 1) {
                const kind = doc.createElement("p");
                kind.className = "kind";
                kind.textContent = "Not used";
                list.append(kind);
            }
            const item = doc.createElement("button");
            item.type = "button";
            item.tabIndex = -1;
            item.className = row.label ? "row" : "row free";
            item.dataset.row = row.button;
            item.toggleAttribute("data-at", index === at);
            item.toggleAttribute("data-picked", index === picked);
            item.toggleAttribute("data-moved", moved.includes(button));
            item.toggleAttribute("data-fixed", !!row.fixed);
            // Our own drawing; the names go in as text.
            const key = doc.createElement("span");
            key.className = "key";
            key.innerHTML = padGlyph(button, family, { exact: true });
            const what = doc.createElement("span");
            what.className = "what";
            what.textContent = row.label || nameOf(button);
            if (row.note) {
                const note = doc.createElement("em");
                // Names in it are drawn as the buttons they are on now.
                for (const part of row.note.split(/(\{[a-z-]+\})/)) {
                    const named = /^\{([a-z-]+)\}$/.exec(part)?.[1];
                    if (!named) note.append(part);
                    else
                        note.insertAdjacentHTML(
                            "beforeend",
                            padGlyph(
                                padButtonNow(named, group().id, layout),
                                family,
                                { exact: true }
                            )
                        );
                }
                what.append(note);
            }
            const more = doc.createElement("small");
            more.textContent =
                index === picked
                    ? "Swap with…"
                    : row.fixed
                    ? "Fixed"
                    : row.hold
                    ? "Hold"
                    : "";
            item.append(key, what, more);
            item.onclick = () => {
                at = index;
                press();
            };
            list.append(item);
        });
        list.scrollTop = from;
        list.querySelector("[data-at]")?.scrollIntoView?.({
            block: "nearest",
        });

        if (drawing.dataset.family !== family) {
            drawing.dataset.family = family;
            drawing.innerHTML = padPicture(family);
        }
        const used = new Set(group().rows.map((row) => nowFor(row)));
        for (const one of drawing.querySelectorAll("[data-pad-button]")) {
            const name = one.getAttribute("data-pad-button") ?? "";
            one.toggleAttribute("data-used", used.has(name));
            one.toggleAttribute("data-on", at > 0 && nowOf(at) === name);
            one.toggleAttribute(
                "data-picked",
                picked > 0 && nowOf(picked) === name
            );
        }
        const row = at > 0 ? all[at - 1] : null;
        find(".says strong").textContent = row
            ? row.label || "Not used"
            : "Layout";
        find(".says span").textContent =
            says || (row ? nameOf(nowOf(at)) : "Left and right to change it");

        const hint = (buttons: string[], label: string) =>
            `<span>${buttons
                .map((name) => padGlyph(name, family, { exact: true }))
                .join("")}${label}</span>`;
        foot.innerHTML = !activePad()
            ? `<span>${
                  picked > 0
                      ? "Choose the row to swap it with"
                      : "Choose a row, then the row to swap it with"
              }</span>`
            : picked > 0
            ? hint(["button-a"], "Swap with this row") +
              hint(["button-b"], "Cancel") +
              "<span>Or press the button you want</span>"
            : hint(["button-a"], "Pick a row") +
              hint(["button-b"], "Done") +
              (map.groups.length > 1
                  ? hint(["dpad-left", "dpad-right"], "Change page")
                  : "") +
              "<span>Press any button to find its row</span>";
    }

    function change(next: PadLayout, moved: string[] = []) {
        layout = next;
        if (presetNow() < 0) custom = layout;
        options.onChange(layout);
        draw(moved);
    }
    function step(by: number) {
        if (picked > 0) return;
        const all = custom
            ? [...presets, { label: "Custom", layout: custom }]
            : presets;
        const from = presetNow() < 0 ? all.length - 1 : presetNow();
        at = 0;
        says = "";
        if (all.length < 2) return draw();
        change(all[(from + by + all.length) % all.length].layout);
        void rumble("tap");
    }
    function turn(to: number) {
        const next = (to + map.groups.length) % map.groups.length;
        if (picked > 0 || next === page) return;
        page = next;
        at = 1;
        says = "";
        list.scrollTop = 0;
        void rumble("tap");
        draw();
    }
    /** Exchanges the picked row with a button, and stays on the row. */
    function swap(button: string) {
        const from = nowOf(picked);
        const other = rows().find(
            (one) => one.button === rowOn(group(), layout, button)
        );
        at = picked;
        picked = -1;
        if (from === button) return draw();
        void rumble("select");
        says =
            `Now on ${nameOf(button)}` +
            (other?.label ? `. ${other.label} is on ${nameOf(from)}` : "");
        change(swapButtons(map, layout, group().id, from, button), [
            from,
            button,
        ]);
    }
    /** A, Enter or a click on the row in focus. */
    function press() {
        says = "";
        if (at === 0) return step(1);
        if (rows()[at - 1].fixed) return keep(nowOf(at));
        if (picked > 0) return swap(nowOf(at));
        picked = at;
        void rumble("tap");
        draw();
    }
    function back() {
        if (picked < 0) return close();
        at = picked;
        picked = -1;
        void rumble("back");
        draw();
    }
    function move(direction: Direction) {
        says = "";
        if (direction === "left" || direction === "right") {
            const by = direction === "right" ? 1 : -1;
            if (at === 0) step(by);
            else if (map.groups.length > 1) turn(page + by);
            return;
        }
        // The layout line can't be swapped with.
        const first = picked > 0 ? 1 : 0;
        const next = Math.max(
            first,
            Math.min(rows().length, at + (direction === "down" ? 1 : -1))
        );
        if (next === at) return;
        at = next;
        void rumble("tap");
        draw();
    }
    /** Says that a button stays where it is. */
    function keep(button: string) {
        const row = rows().find((one) => one.fixed && one.button === button);
        says = `${nameOf(button)}${
            row ? ` is ${row.label}, and` : ""
        } stays where it is`;
        void rumble("deny");
        draw();
    }
    /** Any other button on the controller: its row, or the swap itself. */
    function pressed(button: string) {
        const name = rowOn(group(), layout, button);
        if (!name) return keep(button);
        if (picked > 0) return swap(button);
        at = rows().findIndex((row) => row.button === name) + 1;
        says = "";
        void rumble("tap");
        draw();
    }

    // ------------------------------------------------------------- devices
    host.addEventListener("keydown", (event) => {
        const key = event.key;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        // Tab goes through Done and the arrows as in any dialog.
        const onButton = !!root.activeElement?.matches("button:not(.row)");
        if (key === "Escape") back();
        else if (/^Arrow(Up|Down|Left|Right)$/.test(key))
            move(key.slice(5).toLowerCase() as Direction);
        else if ((key === "Enter" || key === " ") && !onButton) press();
        else {
            event.stopPropagation();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    });
    host.addEventListener("keyup", (event) => event.stopPropagation());
    const [before, after] = preset.querySelectorAll("button");
    before.onclick = () => step(-1);
    after.onclick = () => step(1);
    find(".done").onclick = () => close();

    // What is down as it opens belongs to the menu that opened it.
    let previous: PadReading | undefined = readPadState(activePad());
    let frame = 0;
    const repeat = { held: undefined } as Parameters<typeof padDirection>[2];
    padDirection(previous, 0, repeat);
    const tick = (now: number) => {
        if (!alive) return;
        frame = requestAnimationFrame(tick);
        const pad = activePad();
        if (!pad) return void (previous = undefined);
        const reading = readPadState(pad, previous);
        previous = reading;
        for (const [name, button] of Object.entries(reading.buttons))
            if (button.down || button.up)
                drawing
                    .querySelector(`[data-pad-button="${name}"]`)
                    ?.toggleAttribute("data-down", button.pressed);
        const direction = padDirection(reading, now, repeat);
        if (direction) move(direction);
        for (const [name, button] of Object.entries(reading.buttons)) {
            // Start is the page's; the d-pad moves here.
            if (!button.down || /^(dpad-|button-start)/.test(name)) continue;
            if (name === "button-a") press();
            else if (name === "button-b") back();
            else pressed(name);
            if (!alive) return;
        }
    };
    if (typeof requestAnimationFrame === "function")
        frame = requestAnimationFrame(tick);
    const redraw = () => draw();
    const stop = onDeviceChange(redraw);
    globalThis.addEventListener?.("gamepadconnected", redraw);
    globalThis.addEventListener?.("gamepaddisconnected", redraw);

    const focused = doc.activeElement as HTMLElement | null;
    function dispose() {
        if (!alive) return;
        alive = false;
        cancelAnimationFrame(frame);
        stop();
        globalThis.removeEventListener?.("gamepadconnected", redraw);
        globalThis.removeEventListener?.("gamepaddisconnected", redraw);
        host.remove();
        if (focused?.isConnected) focused.focus({ preventScroll: true });
    }
    function close() {
        if (!alive) return;
        void rumble("back");
        dispose();
        options.onClose?.();
    }
    parent.append(host);
    draw();
    panel.focus({ preventScroll: true });
    return { element: host, close, dispose };
}

let own: PadRemap | undefined;
/**
 * Opens the screen from a game's own menu, for example on a "Controller"
 * button. On Oncyber the page shows it, over the paused game; a game opened
 * on its own shows it itself. False when the game has no buttons to change.
 */
export function openPadRemap(
    options: Partial<
        Pick<PadRemapOptions, "name" | "className" | "onClose">
    > = {}
): boolean {
    const link = padLink();
    if (!link) return false;
    if (link.page) {
        link.closed = options.onClose;
        link.post({ open: true });
        return true;
    }
    own?.dispose();
    link.hold?.();
    own = createPadRemap(document.body, {
        ...options,
        map: link.map,
        layout: padLayout(),
        onChange: (layout) => link.choose(layout),
        onClose() {
            own = undefined;
            link.release?.();
            options.onClose?.();
        },
    });
    return true;
}
