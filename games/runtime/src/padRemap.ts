import {
    activePad,
    buttonLabel,
    currentFamily,
    onDeviceChange,
    readPadState,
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
import { padPicture } from "./padPicture.ts";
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

// -------------------------------------------------------------- the screen

/** How long it takes to go. */
const LEAVE_MS = 200;

const STYLE = `
:host{position:fixed;inset:0;z-index:2147483600;display:block;color:var(--remap-ink,#fff);
  font:400 15px/20px var(--remap-font,system-ui,sans-serif);-webkit-tap-highlight-color:transparent}
*{box-sizing:border-box}
.shade{position:absolute;inset:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;padding:24px 32px;
  background:var(--remap-shade,rgba(16,16,15,.96))}
.panel{width:min(1120px,100%);height:min(700px,100%);display:grid;outline:0;
  grid-template:auto minmax(0,1fr) auto/minmax(0,400px) minmax(0,1fr);gap:20px 64px}
header{grid-column:1/-1;display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
h2{margin:0;font-size:28px;line-height:34px;font-weight:500;letter-spacing:-.01em}
header p{margin:2px 0 0;color:var(--remap-soft,rgba(255,255,255,.62))}
header p:empty{display:none}
button{appearance:none;border:0;margin:0;padding:0;background:none;color:inherit;font:inherit;cursor:pointer}
.done{flex:none;display:flex;align-items:center;gap:10px;height:44px;padding:0 20px 0 12px;border-radius:999px;background:var(--remap-hover,rgba(255,255,255,.12));font-weight:500;transition:background 120ms,transform 120ms}
.done svg{width:24px;height:24px;font-size:24px;transition:opacity 120ms}
.done .cross{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.done svg:not(.cross){border-radius:50%;background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e)}
.panel[data-picking] .done svg:not(.cross){opacity:.35}
.done:active,:host([data-leaving]) .done{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e);transform:scale(.96)}
.side{display:grid;grid-template-rows:auto auto minmax(0,1fr);min-height:0}
.tabs{display:flex;gap:24px;padding:0 14px}
.tabs:empty{display:none}
.tabs button{padding:8px 0 10px;color:var(--remap-soft,rgba(255,255,255,.62));font-weight:500;box-shadow:inset 0 -2px transparent;transition:color 120ms}
.tabs button[aria-selected=true]{color:inherit;box-shadow:inset 0 -2px currentColor}
.preset{display:flex;align-items:center;min-height:48px;padding:0 4px 0 14px;border-radius:var(--remap-radius,12px)}
.preset span{flex:1;color:var(--remap-soft,rgba(255,255,255,.62))}
.preset b{min-width:84px;text-align:center;font-weight:500}
.preset button{width:36px;height:40px;display:grid;place-items:center;opacity:.7}
.preset svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.list{overflow:auto;scroll-padding:9px 0 32px;min-height:0;padding:9px 0 20px;border-top:1px solid var(--remap-line,rgba(255,255,255,.18));overscroll-behavior:contain;
  scrollbar-width:none;-webkit-mask:linear-gradient(#000 calc(100% - 28px),transparent);mask:linear-gradient(#000 calc(100% - 28px),transparent)}
.list::-webkit-scrollbar{display:none}
.row{width:100%;min-height:46px;display:flex;align-items:center;gap:14px;padding:5px 14px 5px 8px;text-align:left;
  border-radius:var(--remap-radius,12px)}
.row+.row{margin-top:2px}
.row .key{flex:0 0 48px;display:grid;place-items:center;font-size:28px;line-height:1}
.panel>:not(.pad) svg>:is(circle,rect):first-child,.says svg>:is(circle,rect):first-child{fill:currentColor;fill-opacity:.1;stroke-opacity:0}
.row .what{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:500}
.row small{flex:none;font-size:13px;opacity:.6}
.row{position:relative}.row:has(em) small{position:absolute;right:14px;top:6px}
.row em{display:block;font-style:normal;font-weight:400;font-size:13px;line-height:18px;opacity:.62}
.row em svg{font-size:17px;vertical-align:-3.5px;margin:0 1px}
.row[data-fixed] .what,.row[data-fixed] .key,.row.free .what,.row.free .key{opacity:.5}
@media(hover:hover){.row:hover,.preset button:hover{background:var(--remap-hover,rgba(255,255,255,.12))}
  .preset button:hover{border-radius:10px;opacity:1}.done:hover{background:var(--remap-line,rgba(255,255,255,.24))}.tabs button:hover{color:inherit}}
.row[data-at],.preset[data-at]{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e)}
.preset[data-at] span{color:inherit}
.row[data-at].free .what,.row[data-at].free .key,.row[data-at][data-fixed] .what,.row[data-at][data-fixed] .key{opacity:.7}
.row[data-picked]{box-shadow:inset 0 0 0 2px var(--remap-chosen,#fff)}
.row[data-picked]:not([data-at]){background:var(--remap-hover,rgba(255,255,255,.12))}
.row[data-moved] .key{animation:moved 320ms cubic-bezier(.2,.8,.2,1)}
.kind{margin:18px 14px 6px;font-size:13px;color:var(--remap-soft,rgba(255,255,255,.62))}
.pad{display:grid;grid-template-rows:minmax(0,auto) auto;align-content:center;justify-items:center;gap:28px;min-height:0;min-width:0}
.drawing{width:100%;min-height:0;display:grid;justify-items:center}
.drawing svg{filter:drop-shadow(0 8px 8px rgba(0,0,0,.32));display:block;width:100%;max-width:580px;max-height:min(460px,56vh);overflow:visible;fill:none;stroke:none}
.drawing :is(.skin,.plate){fill:url(#oncyber-pad-skin);stroke:url(#oncyber-pad-rim);stroke-width:.75}
.drawing .fill{fill:url(#oncyber-pad-skin)}
.drawing .edge{stroke:url(#oncyber-pad-rim);stroke-width:.75}
.drawing .plate{fill-opacity:.83}
.drawing .core{fill:#000;fill-opacity:.35;stroke:currentColor;stroke-opacity:.12;stroke-width:.5}
.drawing .well{fill:#000;fill-opacity:.4;stroke:currentColor;stroke-opacity:.14;stroke-width:.5}
.drawing .dot{fill:currentColor;fill-opacity:.1}
.drawing [data-pad-button]{stroke:currentColor;stroke-width:.85;stroke-linecap:round;stroke-linejoin:round;color:var(--remap-ink,#fff)}
.drawing[data-family="playstation"] [data-pad-button="button-a"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#a5cdff)}
.drawing[data-family="playstation"] [data-pad-button="button-b"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#ffa9af)}
.drawing[data-family="playstation"] [data-pad-button="button-x"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#ffc1e8)}
.drawing[data-family="playstation"] [data-pad-button="button-y"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#9cecd6)}
.drawing[data-family="xbox"] [data-pad-button="button-a"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#aaf198)}
.drawing[data-family="xbox"] [data-pad-button="button-b"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#ffa5a6)}
.drawing[data-family="xbox"] [data-pad-button="button-x"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#9dceff)}
.drawing[data-family="xbox"] [data-pad-button="button-y"]:not([data-on]){color:color-mix(in srgb,var(--remap-ink,#fff) 24%,#ffe382)}
.drawing [data-pad-button]>*{stroke-opacity:.35;transition:stroke-opacity 120ms,fill-opacity 120ms}
.drawing .back{stroke:url(#oncyber-pad-rim);stroke-width:.62;fill:url(#oncyber-pad-key);filter:url(#oncyber-pad-lift)}
.drawing .rim{stroke-width:.5}
.drawing .fine{stroke-width:.6}
.drawing .mark{stroke:none;fill:currentColor;fill-opacity:.35}
.drawing text{font-family:var(--remap-font,system-ui,sans-serif);font-weight:600;text-anchor:middle;fill:currentColor;fill-opacity:.35;stroke:none}
.drawing [data-used]>*{stroke-opacity:1}
.drawing [data-used] :is(text,.mark){fill-opacity:1}
.drawing [data-used] .back{fill-opacity:1}
.drawing [data-used] .rim{stroke-opacity:.3}
.drawing [data-down] .back{fill:currentColor;fill-opacity:.45;filter:none}
.drawing [data-on]{color:var(--remap-chosen-ink,#0c0c0e)}
.drawing [data-on]>*{stroke-opacity:1}
.drawing [data-on] :is(text,.mark){fill-opacity:1}
.drawing [data-on] .back{fill:url(#oncyber-pad-lit);fill-opacity:1;stroke:none}
.drawing [data-picked]:not([data-on]) .back{stroke:var(--remap-chosen,#fff);stroke-width:1.1;stroke-opacity:1}
.says{min-height:52px;text-align:center}
.says strong{display:flex;align-items:center;justify-content:center;gap:10px;font-size:18px;line-height:28px;font-weight:500}
.says strong svg{flex:none;font-size:26px}
.says span{color:var(--remap-soft,rgba(255,255,255,.62))}
footer{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px 24px;min-height:24px;padding-left:14px;color:var(--remap-soft,rgba(255,255,255,.62))}
footer span{display:inline-flex;align-items:center;gap:8px}
footer svg{font-size:22px;color:var(--remap-ink,#fff)}
button:focus-visible{outline:2px solid var(--remap-chosen,#fff);outline-offset:2px}
/* In: the dark first, then the rows, and the controller rises into the hands.
   Out: the same way back, quicker. Only opacity and transform, so the world
   behind keeps its frames. */
:host([data-leaving]){pointer-events:none}
.shade{animation:fade 240ms ease-out backwards}
header,.side{animation:rise 340ms 60ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.side{animation-delay:90ms}
.drawing{animation:lift 460ms 60ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.says,footer{animation:fade 260ms 220ms ease-out backwards}
:host([data-leaving]) .shade{opacity:0;transition:opacity ${LEAVE_MS}ms ease-in}
:host([data-leaving]) .panel{transform:translateY(8px);transition:transform ${LEAVE_MS}ms ease-in}
:host([data-leaving]) .drawing{transform:translateY(20px) scale(.96);transition:transform ${LEAVE_MS}ms ease-in}
@keyframes fade{from{opacity:0}}
@keyframes rise{from{opacity:0;transform:translateY(12px)}}
@keyframes lift{from{opacity:0;transform:translateY(40px) scale(.92)}}
@keyframes moved{from{transform:scale(.55);opacity:0}}
@media(max-width:900px){.panel{gap:16px 32px;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@media(max-width:700px) and (orientation:portrait){
  .shade{padding:16px}
  .panel{height:100%;grid-template:auto auto minmax(0,1fr) auto/minmax(0,1fr);gap:12px}
  h2{font-size:24px;line-height:30px}
  .pad{grid-row:2;gap:8px}.drawing svg{height:min(27vh,240px)}.says{min-height:48px}footer{padding:0}
}
@media(max-height:480px) and (orientation:landscape){
  .shade{padding:10px 16px}.panel{gap:6px 24px;height:100%}
  h2{font-size:18px;line-height:32px}header p{display:none}.done{height:36px}.pad{gap:6px}.drawing svg{max-height:46vh}
  .tabs button{padding:4px 0 6px}.preset{min-height:40px}.says strong{font-size:15px;line-height:24px}.says{min-height:44px}
}
@media(prefers-reduced-motion:reduce){header,.side,.drawing,.row[data-moved] .key{animation:none}*{transform:none!important}:not(.shade){transition:none!important}}
`;

const CROSS =
    '<svg class="cross" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>';

export interface PadRemap {
    element: HTMLElement;
    /** Closes it as the player would. It fades out by itself. */
    close(): void;
    /** The same without telling `onClose`. */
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
<header><div><h2>Controller buttons</h2><p></p></div><button type="button" class="done"></button></header>
<div class="side"><div class="tabs" role="tablist"></div><div class="preset"><span>Layout</span><button type="button" aria-label="Previous layout"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5L5.5 8l4.5 4.5"/></svg></button><b aria-live="polite"></b><button type="button" aria-label="Next layout"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5"/></svg></button></div><div class="list"></div></div>
<div class="pad"><div class="drawing"></div><div class="says" role="status"><strong></strong><span></span></div></div>
<footer></footer></div></div>`;
    const find = <T extends Element = HTMLElement>(selector: string) =>
        root.querySelector(selector) as T;
    const panel = find(".panel"),
        tabs = find(".tabs"),
        preset = find(".preset"),
        list = find(".list"),
        drawing = find(".drawing"),
        foot = find("footer"),
        done = find(".done");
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
        // Our own drawing; the name goes in as text.
        const title = find(".says strong");
        title.innerHTML = row
            ? padGlyph(nowOf(at), family, { exact: true })
            : "";
        title.append(row ? row.label || "Not used" : "Layout");
        find(".says span").textContent =
            says || (row ? "" : "Left and right to change it");

        // The way out, with the button that does it.
        panel.toggleAttribute("data-picking", picked > 0);
        done.innerHTML = `${
            activePad() ? padGlyph("button-b", family, { exact: true }) : CROSS
        }<span>Done</span>`;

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
    done.onclick = () => close();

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
        // Until it is gone it still keeps the page from hearing the button
        // that closed it (pagePad.ts, `ownsPad`).
        host.setAttribute("data-leaving", "");
        if (focused?.isConnected) focused.focus({ preventScroll: true });
        setTimeout(() => host.remove(), LEAVE_MS);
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
