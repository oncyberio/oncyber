import {
    activePad,
    currentFamily,
    onDeviceChange,
    readPadState,
    type PadReading,
} from "./pad.ts";
import { padGlyph } from "./padGlyphs.ts";
import {
    choiceOf,
    chooseLayout,
    padButtonNow,
    padChoices,
    padLayout,
    rowOn,
    RUN_SIDES,
    runOn,
    runSide,
    swapButtons,
    type PadGroup,
    type PadLayout,
    type PadMap,
    type PadRow,
} from "./padLayout.ts";
import { padLink, storedLayout, storeLayout } from "./padLink.ts";
import { padDirection, type Direction } from "./padMenu.ts";
import { PAD_PICTURE_STYLE, padPicture } from "./padPicture.ts";
import { rumble } from "./rumble.ts";

/**
 * The screen where a player changes the buttons of a controller. At the left
 * is all it does, a row for each button: pick a row, pick another, and the
 * two swap, or press the button the first should be on. Over the rows is the
 * layout in use, one of those the game offers; left and right go to the
 * next, which is in use at once. At the right is the controller itself, with
 * the button in focus lit. By controller, mouse, finger or keyboard, with
 * the names of the controller connected. Oncyber's page draws it for every
 * game from its menu, so most games need nothing here; `openPadRemap()`
 * opens it from a game's own menu. See docs/games/controllers.md.
 *
 * Its look comes from custom properties on the element, each with a plain
 * default: `--remap-shade`, `--remap-ink`, `--remap-soft`, `--remap-line`,
 * `--remap-hover`, `--remap-chosen`, `--remap-chosen-ink`, `--remap-font`,
 * `--remap-size`, `--remap-word`, `--remap-radius`, `--remap-left`,
 * `--remap-foot`, `--remap-ease`.
 */
export interface PadRemapOptions {
    map: PadMap;
    layout?: PadLayout;
    /** After each change. */
    onChange(layout: PadLayout): void;
    /** Closed by the player, once. */
    onClose?(): void;
    /** Beside the title: the game's name. */
    name?: string;
    /** Its id. The player's own buttons are kept under it, to flip back to. */
    game?: string;
    className?: string;
    /** This screen's own words in the player's language. */
    say?(text: string): string;
}

// -------------------------------------------------------------- the screen

/** How long it takes to go. */
const LEAVE_MS = 240;
/** How long two buttons take to each other's row. */
const PASS_MS = 440;

const STYLE = `
:host{position:fixed;inset:0;z-index:2147483600;display:block;color:var(--remap-ink,#fff);
  font:400 var(--remap-size,clamp(15px,1.07vw,21px))/1.3 var(--remap-font,system-ui,sans-serif);letter-spacing:normal;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
*{box-sizing:border-box}
.shade{position:absolute;inset:0;background:var(--remap-shade,rgba(9,9,11,.95))}
.panel{--out:14px;--row:clamp(36px,4.75vh,60px);position:absolute;inset:0;display:grid;outline:0;column-gap:clamp(28px,4.6vw,110px);
  grid-template:auto minmax(0,1fr) var(--remap-foot,clamp(64px,10vh,120px))/minmax(0,clamp(350px,33vw,660px)) minmax(0,1fr);
  padding:max(20px,env(safe-area-inset-top)) clamp(24px,4.8vw,110px) 0 var(--remap-left,max(4.8vw,92px))}
button{appearance:none;border:0;margin:0;padding:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer}
svg{display:block}
.done{position:absolute;z-index:1;left:max(24px,env(safe-area-inset-left));top:max(20px,env(safe-area-inset-top));width:44px;height:44px;
  display:grid;place-items:center;border-radius:50%;background:var(--remap-hover,rgba(255,255,255,.12));
  box-shadow:inset 0 0 0 1px var(--remap-line,rgba(255,255,255,.18));transition:background 120ms,color 120ms,transform 120ms}
.done svg{font-size:28px}
.done .cross{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.done:active,:host([data-leaving]) .done{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e);transform:scale(.96)}
header{grid-column:1/-1;min-height:44px;display:flex;flex-wrap:wrap;align-items:baseline;align-content:center;gap:0 .9em}
h2{margin:0;font-size:var(--remap-word,clamp(24px,min(2.5vw,4.6vh),52px));line-height:1.2;font-weight:500;letter-spacing:-.035em}
header p{margin:0;color:var(--remap-soft,rgba(255,255,255,.62))}
.list{position:relative;grid-area:2/1;min-height:0;margin:clamp(10px,2.6vh,34px) calc(var(--out)*-1) 0;padding-bottom:22px;overflow:hidden auto;overscroll-behavior:contain;
  scrollbar-width:none;-webkit-mask:linear-gradient(#000 calc(100% - 22px),transparent);mask:linear-gradient(#000 calc(100% - 22px),transparent)}
.list::-webkit-scrollbar{display:none}
/* The white of what is in focus, on its way from one row to the next. */
.glide{position:absolute;left:0;right:0;top:0;height:var(--h,0);border-radius:var(--remap-radius,12px);background:var(--remap-chosen,#fff);transform:translateY(var(--y,0))}
.glide[data-moves]{transition:transform 280ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)),height 280ms var(--remap-ease,cubic-bezier(.2,.8,.2,1))}
.panel[data-asks] .glide{animation:asks 1.1s ease-in-out infinite}
.row,.layout{position:relative;width:100%;min-height:var(--row);display:flex;align-items:center;gap:.85em;padding:.2em calc(var(--out) + 2px) .2em var(--out);
  border-radius:var(--remap-radius,12px);transition:color 90ms,opacity 160ms}
.key{flex:none;display:grid;place-items:center;width:1.35em;font-size:1.62em;line-height:1}
.what{flex:1;min-width:0;font-weight:500;line-height:1.15;overflow-wrap:anywhere}
.gets{flex:none;display:flex;align-items:center;gap:.45em;font-size:1.05em}
.gets:empty{display:none}
.gets svg{font-size:1.55em}
.arrow.arrow{width:.72em;height:.72em;font-size:1em;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.row small{flex:none;font-size:.88em;opacity:.62}
.row small:empty,.gets:not(:empty)+small{display:none}
.row[data-free] .key,.row[data-free] .what{opacity:.55}
.list[data-shows] .row:not([data-shown]){opacity:.4}
.row[data-picked]{box-shadow:inset 0 0 0 1.5px var(--remap-chosen,#fff)}
.row[data-at],.layout[data-at]{color:var(--remap-chosen-ink,#0c0c0e)}
.layout{cursor:pointer;gap:.2em}
.layout .what{font-weight:400;opacity:.62}
.layout[data-at] .what{opacity:.72}
.flip{flex:none;display:grid;place-items:center;width:2.4em;height:2.4em;opacity:.7;transition:opacity 140ms}
.layout[data-at] .flip{opacity:1}
.flip .arrow.arrow{width:.95em;height:.95em;transition:translate 180ms var(--remap-ease,cubic-bezier(.2,.8,.2,1))}
.flip:is(:active,[data-hit]) .arrow.arrow{translate:calc(var(--by)*5px) 0;transition-duration:60ms}
.layout[data-one] .flip{visibility:hidden}
.layout[data-one]{cursor:default}
.name{display:grid;justify-items:center;min-width:0;font-weight:500;white-space:nowrap}
.name>*{grid-area:1/1;font-style:normal}
.name i{visibility:hidden}
.name span{animation:turn-in 320ms 50ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.name [data-gone]{opacity:0;animation:turn-out 120ms ease-in}
.tabs{position:relative;display:flex;align-items:center;gap:1.5em;padding:.55em var(--out) .3em;font-weight:500}
.tabs:empty{display:none}
.tabs svg{font-size:1.5em;opacity:.72}
.tabs kbd{font:inherit;font-size:.76em;line-height:1;padding:.36em .55em;border-radius:.45em;box-shadow:inset 0 0 0 1px currentColor;opacity:.4}
.tabs button{position:relative;padding:.5em 0;color:var(--remap-soft,rgba(255,255,255,.62));transition:color 120ms}
.tabs button::after{content:"";position:absolute;left:0;right:0;bottom:.2em;height:1.5px;border-radius:2px;background:currentColor;opacity:0;transform:scaleX(.3);transition:opacity 140ms,transform 260ms var(--remap-ease,cubic-bezier(.2,.8,.2,1))}
.tabs button[aria-selected=true]{color:inherit}
.tabs button[aria-selected=true]::after{opacity:1;transform:none}
/* What stays where it is: said once, small, under the rest. */
.kept{position:relative;display:flex;flex-wrap:wrap;gap:0 1.3em;padding:.75em var(--out) 0;color:var(--remap-soft,rgba(255,255,255,.62));font-size:.92em}
.kept:empty{display:none}
.kept .row{width:auto;min-height:2.1em;padding:0;gap:.45em}
.kept .key{width:auto;font-size:1.45em}
.kept .what{font-weight:400}
.pad{grid-area:2/2;min-width:0;min-height:0;display:grid;align-content:center;justify-items:center;gap:clamp(12px,3vh,40px)}
.drawing{width:min(100%,(100vh - 330px)*1.266);min-width:0}
.says{min-height:4.8em;max-width:58ch;text-align:center;text-wrap:balance;color:var(--remap-soft,rgba(255,255,255,.62))}
.says strong{display:flex;align-items:center;justify-content:center;gap:.5em;min-height:1.7em;color:var(--remap-ink,#fff);font-size:1.25em;font-weight:500}
.says svg{display:inline-block;vertical-align:-.3em;font-size:1.4em;margin:0 .08em}
.says strong svg{display:block;margin:0}
.says .pairs{display:flex;flex-wrap:wrap;justify-content:center;gap:.3em 1.5em;margin-top:.35em}
.pairs i{display:inline-flex;align-items:center;gap:.5em;font-style:normal}
.pairs i svg{margin:0}
footer{grid-area:3/1/auto/-1;display:flex;align-items:center;gap:0 2.2em;color:var(--remap-soft,rgba(255,255,255,.62))}
footer span{display:inline-flex;align-items:center;gap:.55em}
footer svg{font-size:1.5em;color:var(--remap-ink,#fff)}
${PAD_PICTURE_STYLE}
@media(hover:hover){.done:hover{background:var(--remap-line,rgba(255,255,255,.24))}.flip:hover .arrow.arrow{translate:calc(var(--by)*2px) 0}.tabs button:hover{color:inherit}}
@media(hover:none){.tabs kbd{display:none}}
button:focus-visible{outline:2px solid var(--remap-chosen,#fff);outline-offset:3px;border-radius:6px}
.done:focus-visible{border-radius:50%}
/* In: the dark first, then the rows from the left, one after the other, and
   the controller rises into the hands. Out: the same way back, quicker. Only
   opacity and transform, so the world behind keeps its frames. */
:host([data-leaving]){pointer-events:none}
.shade,.done,.glide{animation:fade 240ms ease-out backwards}
.glide{animation-delay:120ms}
:is(header>*,.layout,.tabs,.row){animation:slide 480ms calc(40ms + var(--n,0)*18ms) var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.panel[data-in] .row{animation-duration:320ms;animation-delay:calc(var(--n,0)*10ms)}
.drawing{animation:lift 520ms 60ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.says,footer{animation:fade 260ms 220ms ease-out backwards}
:host([data-leaving]) .shade{opacity:0;transition:opacity ${LEAVE_MS}ms ease-in}
:host([data-leaving]) .panel{opacity:0;transition:opacity ${LEAVE_MS}ms ease-in}
:host([data-leaving]) :is(header,.list,.pad){transition:transform ${LEAVE_MS}ms ease-in}
:host([data-leaving]) :is(header,.list){transform:translateX(-30px)}
:host([data-leaving]) .pad{transform:translateY(26px)}
@keyframes fade{from{opacity:0}}
@keyframes slide{from{opacity:0;transform:translateX(-30px)}}
@keyframes turn-in{from{opacity:0;transform:translateX(calc(var(--by,1)*.9em))}}
@keyframes turn-out{from{opacity:1}to{opacity:0;transform:translateX(calc(var(--by,1)*-.7em))}}
@keyframes lift{from{opacity:0;transform:translateY(40px) scale(.94)}}
@keyframes asks{50%{background:color-mix(in srgb,var(--remap-chosen,#fff) 78%,transparent)}}
@media(max-width:760px){
  .panel{--row:46px;grid-template:auto auto minmax(0,1fr)/minmax(0,1fr);padding:max(14px,env(safe-area-inset-top)) 6vw 0}
  .done{left:max(16px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top))}
  header{padding-left:56px}
  .pad{grid-area:2/1;gap:10px;padding-top:14px}.drawing{width:min(76vw,34vh)}.says{min-height:4em}
  .list{grid-area:3/1;margin-top:8px;padding-bottom:max(22px,env(safe-area-inset-bottom))}footer{display:none}
}
@media(max-height:480px) and (min-width:761px){
  .panel{--row:36px;grid-template:auto minmax(0,1fr)/minmax(0,42%) minmax(0,1fr);padding-top:max(10px,env(safe-area-inset-top))}
  .done{top:max(10px,env(safe-area-inset-top))}.list{margin-top:4px}
  .pad{gap:6px}.drawing{width:min(100%,(100vh - 150px)*1.266)}.says{min-height:3.4em;font-size:.9em}footer{display:none}
}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const CROSS =
    '<svg class="cross" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const ARROWS = {
    before: "M7.6 2.2L3.8 6l3.8 3.8",
    after: "M4.4 2.2L8.2 6l-3.8 3.8",
    to: "M1.6 6h8.4M6.6 2.6L10 6 6.6 9.4",
};
const arrow = (way: keyof typeof ARROWS) =>
    `<svg class="arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="${ARROWS[way]}"/></svg>`;

export interface PadRemap {
    element: HTMLElement;
    /** Closes it as the player would. It fades out by itself. */
    close(): void;
    /** The same without telling `onClose`. */
    dispose(): void;
}

/** Words, with a button drawn where its name stands. */
type Says = Array<string | { button: string }>;

export function createPadRemap(
    parent: HTMLElement,
    options: PadRemapOptions
): PadRemap {
    const doc = parent.ownerDocument;
    const { map } = options;
    const say = options.say ?? ((text: string) => text);
    const choices = padChoices(map);
    let layout = options.layout ?? {};
    const own = (one: PadLayout) => choiceOf(map, choices, one) < 0;
    /** The player's own, kept while another one is in use. */
    const kept = `${options.game}:own`;
    let custom = options.game ? storedLayout(kept, map) : null;
    if (own(layout)) custom = layout;
    else if (custom && !own(custom)) custom = null;

    /** The layouts to go through. */
    const offered = () => [
        ...choices,
        ...(custom ? [{ label: "Custom", layout: custom }] : []),
    ];
    const inUse = () => {
        const index = choiceOf(map, choices, layout);
        return index < 0 ? choices.length : index;
    };

    let page = 0;
    /** What is in focus: `layout`, or a row by its button's name. */
    let at = "";
    /** Which way the last layout came from. */
    let flipped = 1;
    /** The row that is getting another button. */
    let picked = "";
    /** Under the controller, until the next move: what just happened. */
    let news: { title: Says; line?: Says } | null = null;
    let alive = true;

    const host = doc.createElement("div");
    host.className = `oncyber-pad-remap ${options.className ?? ""}`.trim();
    host.setAttribute("data-pad-remap", "");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style><div class="shade"></div><div class="panel" role="dialog" aria-modal="true" tabindex="-1">
<button type="button" class="done"></button>
<header><h2></h2><p></p></header>
<div class="list"><span class="glide"></span>
<div class="layout" data-spot="layout" role="group"><span class="what"></span><button type="button" class="flip" data-by="-1" tabindex="-1">${arrow(
        "before"
    )}</button><b class="name" role="status"></b><button type="button" class="flip" data-by="1" tabindex="-1">${arrow(
        "after"
    )}</button></div>
<div class="tabs" role="tablist"></div><div class="rows"></div><div class="kept"></div></div>
<div class="pad"><div class="drawing"></div><div class="says" role="status"><strong></strong><span></span></div></div>
<footer></footer></div>`;
    const find = <T extends Element = HTMLElement>(selector: string) =>
        root.querySelector(selector) as T;
    const panel = find(".panel"),
        list = find(".list"),
        glide = find(".glide"),
        layoutLine = find(".layout"),
        nameBox = find(".name"),
        tabs = find(".tabs"),
        rowBox = find(".rows"),
        keptBox = find(".kept"),
        drawing = find(".drawing"),
        title = find(".says strong"),
        line = find(".says > span"),
        foot = find("footer"),
        done = find(".done");
    panel.setAttribute("aria-label", say("Controller buttons"));
    find("h2").textContent = say("Controller buttons");
    find("header p").textContent = options.name ?? "";
    layoutLine.setAttribute("aria-label", say("Layout"));
    find(".layout .what").textContent = say("Layout");
    for (const one of layoutLine.querySelectorAll<HTMLElement>(".flip")) {
        const by = Number(one.dataset.by);
        one.style.setProperty("--by", String(by));
        one.setAttribute(
            "aria-label",
            say(by < 0 ? "Previous layout" : "Next layout")
        );
    }

    /** A new element in another one. */
    function add(to: Element, tag: string, name = ""): HTMLElement {
        const one = doc.createElement(tag);
        if (name) one.className = name;
        to.append(one);
        return one;
    }
    /** These, in this order, without touching what is there already. */
    function fill(box: Element, parts: Element[]) {
        for (const one of [...box.children])
            if (!parts.includes(one)) one.remove();
        parts.forEach((one, i) => {
            if (box.children[i] !== one)
                box.insertBefore(one, box.children[i] ?? null);
        });
    }
    const glyph = (button: string) =>
        padGlyph(button, currentFamily(), { exact: true });
    /** Our own drawings; every name goes in as text. */
    function write(to: Element, words: Says) {
        to.replaceChildren();
        for (const one of words)
            if (typeof one === "string") to.append(one);
            else to.insertAdjacentHTML("beforeend", glyph(one.button));
    }

    // ------------------------------------------------------ what is where

    const group = (): PadGroup => map.groups[page];
    /** Buttons nothing uses are only places to put something. */
    const rows = (): PadRow[] => [
        ...group().rows.filter((row) => !row.fixed),
        ...(picked
            ? group().free.map((button) => ({ button, label: "" }))
            : []),
        ...group().rows.filter((row) => row.fixed),
    ];
    const rowOf = (name: string) =>
        rows().find(({ button }) => button === name);
    const nowFor = (row: PadRow, on = layout) =>
        row.fixed ? row.button : padButtonNow(row.button, group().id, on);
    const labelOf = (row: PadRow) => say(row.label || "Not used");
    /** "Short pass, Call for ball" is a short pass where there is no room. */
    const short = (row: PadRow) => labelOf(row).split(", ")[0];
    /** What up and down go through. */
    const stops = () => [
        ...(picked || offered().length < 2 ? [] : ["layout"]),
        ...rows()
            .filter((row) => !row.fixed)
            .map(({ button }) => button),
    ];
    /**
     * The rows here that make the layout in use what it is: those the
     * layouts put on different buttons, or those the player has moved.
     */
    const differing = () => {
        if (!choices[inUse()]) {
            const plain = runOn(map, {}, runSide(map, layout) ?? RUN_SIDES[0]);
            return group().rows.filter(
                (row) => nowFor(row) !== nowFor(row, plain)
            );
        }
        const plain = choices.map((one) =>
            runOn(map, one.layout, RUN_SIDES[0])
        );
        return group().rows.filter(
            (row) =>
                !row.fixed &&
                new Set(plain.map((one) => nowFor(row, one))).size > 1
        );
    };

    // ------------------------------------------------------------ drawing

    const parts = new Map<string, HTMLElement>();
    /** The one line of a row, made once. */
    function partOf(row: PadRow): HTMLElement {
        const key = `${page}:${row.button}`;
        const made = parts.get(key);
        if (made) return made;
        const one = doc.createElement("button");
        one.type = "button";
        one.tabIndex = -1;
        one.className = "row";
        one.dataset.spot = row.button;
        one.innerHTML =
            '<span class="key"></span><span class="what"></span><span class="gets"></span><small></small>';
        one.querySelector(".what")!.textContent = labelOf(row);
        one.toggleAttribute("data-fixed", !!row.fixed);
        one.toggleAttribute("data-free", !row.label);
        parts.set(key, one);
        return one;
    }

    /** The name in use, in the place the one before it leaves. */
    function drawName(labels: string[]) {
        const label = labels[inUse()];
        const was = nameBox.querySelector("span:not([data-gone])");
        if (was?.textContent === label) return;
        nameBox.style.setProperty("--by", String(flipped));
        nameBox.replaceChildren(...(was ? [was] : []));
        // As wide as the longest, so the arrows stay where they are.
        for (const one of labels) add(nameBox, "i").textContent = one;
        for (const one of nameBox.querySelectorAll("i"))
            one.setAttribute("aria-hidden", "true");
        was?.setAttribute("data-gone", "");
        was?.setAttribute("aria-hidden", "true");
        add(nameBox, "span").textContent = label;
    }

    function drawTabs(pad: boolean) {
        const pages = map.groups.length > 1 ? map.groups : [];
        tabs.replaceChildren();
        pages.forEach((one, index) => {
            const tab = add(tabs, "button") as HTMLButtonElement;
            tab.type = "button";
            tab.setAttribute("role", "tab");
            tab.setAttribute("aria-selected", String(index === page));
            tab.tabIndex = -1;
            tab.textContent = say(one.label);
            tab.onclick = () => turn(index - page);
        });
        if (!pages.length) return;
        const [before, after] = pad
            ? [glyph("left-bumper"), glyph("right-bumper")]
            : ["<kbd>Q</kbd>", "<kbd>E</kbd>"];
        tabs.insertAdjacentHTML("afterbegin", before);
        tabs.insertAdjacentHTML("beforeend", after);
    }

    /** The row in focus, when it is to swap with the picked one. */
    const other = () => {
        const row = picked && picked !== at ? rowOf(at) : undefined;
        return row?.fixed ? undefined : row;
    };

    function drawRows() {
        const shows = at === "layout" ? differing() : [];
        const goal = other();
        const from = rowOf(picked);
        /** The button a row would be on after the swap. */
        const gets = (row: PadRow) =>
            !goal || !from
                ? ""
                : row === from
                ? nowFor(goal)
                : row === goal
                ? nowFor(from)
                : "";
        const all = rows();
        const made = all.map((row, n) => {
            const one = partOf(row);
            one.style.setProperty("--n", String(n + 2));
            one.toggleAttribute("data-at", at === row.button);
            one.toggleAttribute("data-picked", picked === row.button);
            one.toggleAttribute("data-shown", shows.includes(row));
            write(one.querySelector(".key")!, [{ button: nowFor(row) }]);
            const then = one.querySelector(".gets")!;
            write(then, gets(row) ? [{ button: gets(row) }] : []);
            if (gets(row)) then.insertAdjacentHTML("afterbegin", arrow("to"));
            one.querySelector("small")!.textContent =
                picked === row.button
                    ? say("Swap with…")
                    : row.hold
                    ? say("Hold")
                    : "";
            return one;
        });
        list.toggleAttribute("data-shows", shows.length > 0);
        fill(
            rowBox,
            made.filter((_, n) => !all[n].fixed)
        );
        fill(
            keptBox,
            made.filter((_, n) => all[n].fixed)
        );
    }

    /** The controller, with what is in use and what is in focus. */
    function drawPicture() {
        const family = currentFamily();
        if (drawing.dataset.family !== family) {
            drawing.dataset.family = family;
            drawing.innerHTML = padPicture(family);
        }
        const used = new Set(group().rows.map((row) => nowFor(row)));
        const on = rowOf(at);
        const lit = (at === "layout" ? differing() : on ? [on] : []).map(
            (row) => nowFor(row)
        );
        const from = rowOf(picked);
        for (const one of drawing.querySelectorAll("[data-pad-button]")) {
            // A stick is drawn as the button it also is.
            const name = one.getAttribute("data-pad-button") ?? "";
            const is = [name, name.replace(/-press$/, "")];
            const marks: Array<[string, boolean]> = [
                ["data-used", is.some((name) => used.has(name))],
                ["data-on", is.some((name) => lit.includes(name))],
                ["data-picked", !!from && is.includes(nowFor(from))],
            ];
            for (const [mark, yes] of marks) one.toggleAttribute(mark, yes);
        }
    }

    /** A row's note, with the buttons it names where they are now. */
    const noteOf = (row?: PadRow): Says =>
        (row?.note ?? "")
            .split(/(\{[a-z-]+\})/)
            .filter(Boolean)
            .map((one) => {
                const name = /^\{([a-z-]+)\}$/.exec(one)?.[1];
                return name
                    ? { button: padButtonNow(name, group().id, layout) }
                    : one;
            });
    /** Under the controller: what the row itself has no room for. */
    function drawWords(pad: boolean) {
        const from = rowOf(picked);
        const row = from ?? rowOf(at);
        line.replaceChildren();
        if (news) {
            write(title, news.title);
            write(line, news.line ?? []);
        } else if (row) {
            write(title, [{ button: nowFor(row) }, labelOf(row)]);
            const asks = pad
                ? "Pick another one, or press the button you want"
                : "Pick the one to swap it with";
            write(line, from ? [say(asks)] : noteOf(row));
        } else {
            title.textContent = say(offered()[inUse()].label);
            const pairs = add(line, "span", "pairs");
            for (const one of differing().slice(0, 6))
                write(add(pairs, "i"), [{ button: nowFor(one) }, short(one)]);
        }
    }

    function draw(scroll = true) {
        if (!alive) return;
        const pad = !!activePad();
        const all = offered();
        panel.toggleAttribute("data-asks", !!picked && picked === at);
        drawName(all.map(({ label }) => say(label)));
        layoutLine.toggleAttribute("data-at", at === "layout");
        layoutLine.toggleAttribute("data-one", all.length < 2);
        drawTabs(pad);
        drawRows();
        drawPicture();
        drawWords(pad);

        // The way out, with the button that does it.
        done.innerHTML = pad ? glyph("button-b") : CROSS;
        done.setAttribute("aria-label", say("Done"));
        done.title = say("Done");
        foot.replaceChildren();
        if (pad)
            for (const [button, text] of [
                ["button-a", picked ? "Swap" : "Change"],
                ["button-b", picked ? "Cancel" : "Done"],
            ])
                write(add(foot, "span"), [{ button }, say(text)]);

        const now = at === "layout" ? layoutLine : partOf(rowOf(at)!);
        glide.style.setProperty("--y", `${now.offsetTop}px`);
        glide.style.setProperty("--h", `${now.offsetHeight}px`);
        if (scroll) now.scrollIntoView?.({ block: "nearest" });
    }

    // ------------------------------------------------------------- doing

    /** How far down each button's row is. */
    const places = () =>
        new Map(rows().map((row) => [nowFor(row), partOf(row).offsetTop]));
    /** Each button that moved comes from where it was, past the others. */
    function pass(was: Map<string, number>) {
        const still = "(prefers-reduced-motion: reduce)";
        if (globalThis.matchMedia?.(still).matches) return;
        for (const row of rows()) {
            const one = partOf(row);
            const from = was.get(nowFor(row));
            const key = one.querySelector<HTMLElement>(".key");
            if (from === undefined || from === one.offsetTop || !key?.animate)
                continue;
            const by = from - one.offsetTop;
            const aside = by > 0 ? -18 : 18;
            key.animate(
                [
                    { transform: `translateY(${by}px)` },
                    {
                        transform: `translate(${aside}px,${
                            by * 0.4
                        }px) scale(1.18)`,
                        offset: 0.4,
                    },
                    { transform: "none" },
                ],
                { duration: PASS_MS, easing: "cubic-bezier(.3,.7,.2,1)" }
            );
        }
    }
    function change(next: PadLayout, was = places()) {
        layout = next;
        if (own(layout)) {
            custom = layout;
            if (options.game) storeLayout(kept, custom);
        }
        options.onChange(layout);
        draw();
        pass(was);
    }
    function to(spot: string | undefined, scroll = true) {
        if (!spot || spot === at) return;
        at = spot;
        news = null;
        void rumble("tap");
        draw(scroll);
    }
    const first = () => group().rows.find((row) => !row.fixed)?.button;
    function turn(by: number) {
        const next = (page + by + map.groups.length) % map.groups.length;
        if (picked || next === page) return;
        page = next;
        news = null;
        panel.setAttribute("data-in", "");
        // The same button there, or the top one.
        if (at !== "layout" && (rowOf(at)?.fixed ?? true))
            at = first() ?? "layout";
        void rumble("tap");
        draw();
    }
    /** Exchanges the picked row with a button, and stays on the row. */
    function swap(button: string) {
        const row = rowOf(picked)!;
        const from = nowFor(row);
        const gives = rowOf(rowOn(group(), layout, button) ?? "");
        const was = places();
        at = picked;
        picked = "";
        news = null;
        if (from === button) return draw();
        void rumble("select");
        if (gives?.label)
            news = {
                title: [{ button }, labelOf(row)],
                line: [
                    `${short(gives)} ${say("is now on")} `,
                    { button: from },
                ],
            };
        change(swapButtons(map, layout, group().id, from, button), was);
    }
    /** On to the next layout or the one before, which is in use at once. */
    function flip(by: number) {
        const all = offered();
        news = null;
        if (picked || all.length < 2) return draw();
        const next = all[(inUse() + by + all.length) % all.length];
        flipped = by;
        void rumble("select");
        // Its arrow gives a little, also when a button did it.
        const hit = layoutLine.querySelector(`[data-by="${by}"]`);
        hit?.setAttribute("data-hit", "");
        setTimeout(() => hit?.removeAttribute("data-hit"), 90);
        change(
            choices.includes(next)
                ? chooseLayout(map, choices, layout, next)
                : next.layout
        );
    }
    /** A, Enter or a click on what is in focus. */
    function press() {
        news = null;
        if (at === "layout") return flip(1);
        const row = rowOf(at);
        if (!row) return;
        if (picked) return swap(nowFor(row));
        picked = at;
        void rumble("tap");
        draw();
    }
    function back() {
        if (!picked) return close();
        at = picked;
        picked = "";
        void rumble("back");
        draw();
    }
    function move(direction: Direction) {
        const by = direction === "down" || direction === "right" ? 1 : -1;
        if (direction === "up" || direction === "down") {
            const all = stops();
            to(all[all.indexOf(at) + by]);
        } else if (at === "layout") flip(by);
        else turn(by);
    }
    /** Says that a button stays where it is, or does nothing here. */
    function keep(button: string) {
        const row = rows().find((one) => one.fixed && one.button === button);
        news = {
            title: [{ button }, row ? labelOf(row) : ""],
            line: [say("Stays where it is")],
        };
        void rumble("deny");
        draw();
    }
    /** A button of the controller: the picked one's new place, or its row. */
    function pressed(button: string) {
        const name = rowOn(group(), layout, button);
        if (!name) return keep(button);
        if (picked) return swap(button);
        if (rowOf(name)) return to(name);
        news = { title: [{ button }, say("Not used")] };
        draw();
    }

    // ------------------------------------------------------------- devices
    const spotOf = (event: Event) =>
        (event.target as Element | null)?.closest?.<HTMLElement>(
            "[data-spot], [data-pad-button]"
        );
    panel.addEventListener("click", (event) => {
        const spot = spotOf(event);
        if (!spot) return;
        const button = spot.getAttribute("data-pad-button");
        if (button) {
            // On the drawing too: a press picks it, the next one places it.
            const picks =
                !picked && rowOf(rowOn(group(), layout, button) ?? "");
            pressed(button);
            if (picks) press();
            return;
        }
        const name = spot.dataset.spot ?? at;
        if (rowOf(name)?.fixed) return keep(name);
        if (name === "layout") {
            if (offered().length < 2) return;
            picked = "";
        }
        at = name;
        const by = (event.target as Element).closest<HTMLElement>("[data-by]");
        if (by) flip(Number(by.dataset.by));
        else press();
    });
    // What is under the mouse is what a press would do.
    panel.addEventListener("pointermove", (event) => {
        if (event.pointerType === "touch") return;
        const over = spotOf(event);
        const button = over?.getAttribute("data-pad-button");
        const spot = button
            ? rowOn(group(), layout, button)
            : over?.dataset?.spot;
        if (spot && stops().includes(spot)) to(spot, !!button);
    });
    host.addEventListener("keydown", (event) => {
        const key = event.key;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        // Tab goes to Done and the tabs, as in any dialog.
        const onButton = !!root.activeElement?.matches("button");
        if (key === "Escape") back();
        else if (/^Arrow(Up|Down|Left|Right)$/.test(key))
            move(key.slice(5).toLowerCase() as Direction);
        else if (/^[qe]$/i.test(key)) turn(/e/i.test(key) ? 1 : -1);
        else if ((key === "Enter" || key === " ") && !onButton) press();
        else {
            event.stopPropagation();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    });
    host.addEventListener("keyup", (event) => event.stopPropagation());
    done.onclick = (event) => {
        event.stopPropagation();
        close();
    };

    // What is down as it opens belongs to the menu that opened it.
    let previous: PadReading | undefined = readPadState(activePad());
    let frame = 0;
    const repeat = { held: undefined } as Parameters<typeof padDirection>[2];
    padDirection(previous, 0, repeat);
    const pages = map.groups.length > 1;
    const tick = (now: number) => {
        if (!alive) return;
        frame = requestAnimationFrame(tick);
        // From now on the white goes from row to row.
        glide.setAttribute("data-moves", "");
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
            else if (!picked && pages && name.endsWith("-bumper"))
                turn(name === "right-bumper" ? 1 : -1);
            else pressed(name);
            if (!alive) return;
        }
    };
    if (typeof requestAnimationFrame === "function")
        frame = requestAnimationFrame(tick);
    const redraw = () => draw();
    const stop = onDeviceChange(redraw);
    const outside = ["gamepadconnected", "gamepaddisconnected", "resize"];
    for (const name of outside) globalThis.addEventListener?.(name, redraw);

    const focused = doc.activeElement as HTMLElement | null;
    function dispose() {
        if (!alive) return;
        alive = false;
        cancelAnimationFrame(frame);
        stop();
        for (const name of outside)
            globalThis.removeEventListener?.(name, redraw);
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
    at = first() ?? "layout";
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
        game: link.game,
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
