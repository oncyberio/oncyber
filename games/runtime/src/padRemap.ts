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
    runRow,
    runSide,
    swapButtons,
    type PadGroup,
    type PadLayout,
    type PadMap,
    type PadRow,
} from "./padLayout.ts";
import { padLink, storedLayout, storeLayout } from "./padLink.ts";
import { padDirection, type Direction } from "./padMenu.ts";
import {
    padLeadLines,
    padLeads,
    padPicture,
    type PadLead,
} from "./padPicture.ts";
import { rumble } from "./rumble.ts";

/**
 * The screen where a player changes the buttons of a controller. On top is
 * the layout in use, one of those the game offers: L2 and R2 flip to the one
 * before and the one after, which is in use at once. Under its name are the
 * buttons that differ and the side running is on, and then the controller
 * with everything it does written around it: pick one, press the button it
 * should be on, and the two swap. By controller, mouse, finger or keyboard,
 * with the names of the controller connected. Oncyber's page draws it for
 * every game from its menu, so most games need nothing here;
 * `openPadRemap()` opens it from a game's own menu. See
 * docs/games/controllers.md.
 *
 * Its look comes from custom properties on the element, each with a plain
 * default: `--remap-shade`, `--remap-ink`, `--remap-soft`, `--remap-line`,
 * `--remap-hover`, `--remap-chosen`, `--remap-chosen-ink`, `--remap-font`,
 * `--remap-size`, `--remap-word`, `--remap-foot`, `--remap-ease`.
 */
export interface PadRemapOptions {
    map: PadMap;
    layout?: PadLayout;
    /** After each change. */
    onChange(layout: PadLayout): void;
    /** Closed by the player, once. */
    onClose?(): void;
    /** Over the layout: the game's name. */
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

const STYLE = `
:host{position:fixed;inset:0;z-index:2147483600;display:block;color:var(--remap-ink,#fff);
  font:400 var(--remap-size,clamp(15px,1.07vw,21px))/1.35 var(--remap-font,system-ui,sans-serif);letter-spacing:normal;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
*{box-sizing:border-box}
.shade{position:absolute;inset:0;background:var(--remap-shade,rgba(9,9,11,.95))}
.panel{position:absolute;inset:0;display:grid;outline:0;
  grid-template:auto minmax(0,1fr) var(--remap-foot,clamp(64px,10vh,120px))/minmax(0,1fr);
  padding:clamp(24px,4vh,56px) clamp(24px,4.8vw,92px) 0}
button{appearance:none;border:0;margin:0;padding:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer}
svg{display:block}
.done{position:absolute;z-index:1;left:max(24px,env(safe-area-inset-left));top:max(20px,env(safe-area-inset-top));width:44px;height:44px;
  display:grid;place-items:center;border-radius:50%;background:var(--remap-hover,rgba(255,255,255,.12));
  box-shadow:inset 0 0 0 1px var(--remap-line,rgba(255,255,255,.18));transition:background 120ms,color 120ms,transform 120ms}
.done svg{font-size:28px}
.done .cross{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.done:active,:host([data-leaving]) .done{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e);transform:scale(.96)}
.top{min-width:0;display:grid;justify-items:center;align-content:start}
.where{margin:0 0 .3em;display:flex;flex-wrap:wrap;justify-content:center;gap:.1em .8em}
.where span+span::before{content:"·";margin-right:.8em;opacity:.6}
.layout{display:flex;align-items:center;gap:clamp(8px,1.1vw,22px);max-width:100%;cursor:pointer}
.name{display:grid;justify-items:center;min-width:0;font-size:var(--remap-word,clamp(30px,min(4.25vw,7.4vh),104px));line-height:1.17;letter-spacing:-.045em;font-weight:500;white-space:nowrap;opacity:.66;transition:opacity 140ms}
.layout[data-at] .name{opacity:1}
.name>*{grid-area:1/1;font-style:normal}
.name i{visibility:hidden}
.name span{animation:turn-in 360ms 70ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.name [data-gone]{opacity:0;animation:turn-out 120ms ease-in}
.flip{display:flex;align-items:center;gap:.6em;min-width:2.75em;min-height:2.75em;padding:0 .3em;opacity:.62;transition:opacity 140ms}
.flip:first-child{flex-direction:row-reverse}
.flip svg{flex:none;font-size:1.7em}
.flip .arrow{width:.72em;height:.72em;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.layout[data-at] .flip{opacity:1}
.flip .arrow{transition:translate 180ms var(--remap-ease,cubic-bezier(.2,.8,.2,1))}
.flip:is(:active,[data-hit]) .arrow.arrow{translate:calc(var(--by)*6px) 0;transition-duration:60ms}
.layout[data-one] .flip{display:none}
.keys{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.4em 1.5em;min-height:2em;margin-top:.4em}
.keys small{display:contents;font-size:1em;color:var(--remap-soft,rgba(255,255,255,.62))}
.keys small span{display:inline-flex;align-items:center;gap:.5em}
.keys small svg{flex:none;font-size:1.5em}
@media(min-width:761px) and (min-height:481px){.keys small:not(:empty)+.run::before{content:"";width:1px;height:1.3em;margin-right:.9em;background:var(--remap-line,rgba(255,255,255,.18))}}
.run{display:flex;align-items:center;gap:.5em}
.run[hidden]{display:none}
.run span{margin-right:.3em;opacity:.62;transition:opacity 140ms}
.run[data-at] span{opacity:1}
.run i{font-style:normal;display:grid;place-items:center;min-width:2.9em;height:2em;border-radius:99px;opacity:.5;box-shadow:inset 0 0 0 1px var(--remap-line,rgba(255,255,255,.18));transition:background 140ms,color 140ms,opacity 140ms}
.run i svg{font-size:1.3em}
.run i[data-on]{opacity:1;background:var(--remap-hover,rgba(255,255,255,.12));box-shadow:inset 0 0 0 1px currentColor}
.run[data-at] i[data-on]{background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e);box-shadow:none}
.pad{min-width:0;min-height:0;display:grid;grid-template:auto minmax(0,1fr) auto/minmax(0,1fr);justify-items:center;gap:clamp(8px,1.8vh,24px);padding-top:clamp(10px,2.4vh,32px)}
.tabs{display:flex;align-items:center;gap:1.7em;font-size:1.18em;font-weight:500}
.tabs:empty{display:none}
.tabs svg{font-size:1.45em;opacity:.72}
.tabs kbd{font:inherit;font-size:.72em;line-height:1;padding:.36em .55em;border-radius:.45em;box-shadow:inset 0 0 0 1px currentColor;opacity:.4}
.tabs button{position:relative;padding:.45em 0;color:var(--remap-soft,rgba(255,255,255,.62));transition:color 120ms}
.tabs button::after{content:"";position:absolute;left:50%;bottom:0;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:currentColor;opacity:0}
.tabs button[aria-selected=true]{color:inherit}
.tabs button[aria-selected=true]::after{opacity:1}
/* As large as the room between the tabs and the words under it. */
.room{grid-row:2;width:100%;container-type:size;display:grid;align-items:center}
.board{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,min(48cqw,126.6cqh)) minmax(0,1fr)}
.drawing{grid-area:1/2;min-width:0}
.labels{position:relative;grid-area:1/3;min-width:0}
.labels.left{grid-area:1/1}
.row{position:absolute;left:0;max-width:100%;min-height:2.1em;font-size:1.08em;display:flex;align-items:center;gap:.6em;padding:.2em .85em .2em .35em;border-radius:99px;transform:translateY(-50%);
  transition:top 300ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)),opacity 160ms,background 100ms,color 100ms}
.left .row{left:auto;right:0;flex-direction:row-reverse;padding:.2em .35em .2em .85em;text-align:right}
.row .key{flex:none;font-size:1.55em;line-height:1}
.row .what{min-width:0;font-weight:500;line-height:1.12;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding-bottom:.16em;margin-bottom:-.16em}
.row small{flex:none;font-size:.86em;opacity:.62}
.row[data-fixed]{opacity:.5;cursor:default}
.row[data-free]{opacity:.5}
.board[data-shows] .row:not([data-shown]){opacity:.46}
.row[data-at]{z-index:1;opacity:1;background:var(--remap-chosen,#fff);color:var(--remap-chosen-ink,#0c0c0e)}
.row[data-picked]:not([data-at]){box-shadow:inset 0 0 0 1.5px var(--remap-chosen,#fff)}
.row[data-picked][data-at]{animation:asks 1.1s ease-in-out infinite}
.panel[data-flow] .labels{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px}
.panel[data-flow] .left{align-items:flex-end}
.panel[data-flow] .row{position:static;transform:none}
.panel[data-flow] .leads{display:none}
.says{grid-row:3;min-height:4.4em;max-width:62ch;text-align:center;text-wrap:balance;color:var(--remap-soft,rgba(255,255,255,.62))}
.says strong{display:flex;align-items:center;justify-content:center;gap:.5em;min-height:1.6em;color:var(--remap-ink,#fff);font-size:1.18em;font-weight:500}
.says svg{display:inline-block;vertical-align:-.28em;font-size:1.35em;margin:0 .08em}
.says strong svg{display:block;margin:0}
footer{display:flex;align-items:center;justify-content:center;gap:0 2.2em;color:var(--remap-soft,rgba(255,255,255,.62))}
footer span{display:inline-flex;align-items:center;gap:.55em}
footer svg{font-size:1.5em;color:var(--remap-ink,#fff)}
.drawing svg{filter:drop-shadow(0 8px 8px rgba(0,0,0,.32));width:100%;height:auto;overflow:visible;fill:none;stroke:none}
.drawing :is(.skin,.plate){fill:url(#oncyber-pad-skin);stroke:url(#oncyber-pad-rim);stroke-width:.75}
.drawing .fill{fill:url(#oncyber-pad-skin)}
.drawing .edge{stroke:url(#oncyber-pad-rim);stroke-width:.75}
.drawing .plate{fill-opacity:.83}
.drawing .core{fill:#000;fill-opacity:.35;stroke:currentColor;stroke-opacity:.12;stroke-width:.5}
.drawing .well{fill:#000;fill-opacity:.4;stroke:currentColor;stroke-opacity:.14;stroke-width:.5}
.drawing .dot{fill:currentColor;fill-opacity:.1}
.drawing [data-pad-button]{stroke:currentColor;stroke-width:.85;stroke-linecap:round;stroke-linejoin:round;color:var(--remap-ink,#fff);cursor:pointer}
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
.leads path{stroke:currentColor;stroke-width:.32;stroke-opacity:0;transition:stroke-opacity 160ms}
.leads [data-used]{stroke-opacity:.34}
.drawing[data-shows] .leads [data-used]:not([data-shown]){stroke-opacity:.12}
.drawing .leads [data-used][data-on]{color:var(--remap-ink,#fff);stroke-opacity:1}
@media(hover:hover){.done:hover{background:var(--remap-line,rgba(255,255,255,.24))}.flip:hover .arrow{translate:calc(var(--by)*2px) 0}.tabs button:hover{color:inherit}}
@media(hover:none){.tabs kbd{display:none}}
button:focus-visible{outline:2px solid var(--remap-chosen,#fff);outline-offset:3px;border-radius:6px}
.done:focus-visible{border-radius:50%}
/* In: the dark first, then the words from above, one after the other, and
   the controller rises into the hands. Out: the same way back, quicker. Only
   opacity and transform, so the world behind keeps its frames. */
:host([data-leaving]){pointer-events:none}
.shade{animation:fade 240ms ease-out backwards}
.done{animation:fade 240ms ease-out backwards}
.top>*{animation:slide 520ms 40ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.top>:nth-child(2){animation-delay:72ms}.top>:nth-child(3){animation-delay:104ms}
.drawing{animation:lift 520ms 60ms var(--remap-ease,cubic-bezier(.2,.8,.2,1)) backwards}
.tabs,.says,footer{animation:fade 260ms 220ms ease-out backwards}
.row{animation:fade 260ms 200ms ease-out backwards}
.panel[data-in] .row{animation-delay:0ms}
:host([data-leaving]) .shade{opacity:0;transition:opacity ${LEAVE_MS}ms ease-in}
:host([data-leaving]) .panel{opacity:0;transition:opacity ${LEAVE_MS}ms ease-in}
:host([data-leaving]) :is(.top,.pad){transition:transform ${LEAVE_MS}ms ease-in}
:host([data-leaving]) .top{transform:translateY(-26px)}
:host([data-leaving]) .pad{transform:translateY(26px)}
@keyframes fade{from{opacity:0}}
@keyframes slide{from{opacity:0;transform:translateY(-26px)}}
@keyframes turn-in{from{opacity:0;transform:translateX(calc(var(--by,1)*1.1em))}}
@keyframes turn-out{from{opacity:1}to{opacity:0;transform:translateX(calc(var(--by,1)*-.8em))}}
@keyframes lift{from{opacity:0;transform:translateY(40px) scale(.94)}}
@keyframes asks{50%{background:color-mix(in srgb,var(--remap-chosen,#fff) 72%,transparent)}}
@media(max-width:760px){
  .panel{display:block;overflow:hidden auto;overscroll-behavior:contain;padding:max(24px,calc(env(safe-area-inset-top) + 20px)) 6vw 32px;scrollbar-width:none}
  .done{position:fixed;left:max(16px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top))}
  .where{padding:0 52px;margin-bottom:.8em;text-align:center}.name{font-size:40px}
  .pad{margin-top:16px}.room{container-type:normal;display:block}
  .board{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 8px}.drawing{grid-area:1/1/auto/-1;justify-self:center;width:min(100%,340px)}
  .labels{grid-area:2/2}.labels.left{grid-area:2/1}.panel[data-flow] .labels{align-items:flex-start;justify-content:flex-start}
  .left .row{flex-direction:row;text-align:left;padding:.2em .85em .2em .35em}
  .says{position:sticky;bottom:-32px;padding:10px 0 4px;min-height:0}footer{display:none}
}
@media(max-height:480px) and (min-width:761px){
  .panel{grid-template:minmax(0,1fr)/minmax(0,30%) minmax(0,1fr);padding:14px max(20px,env(safe-area-inset-right)) 10px max(20px,env(safe-area-inset-left))}
  .top{align-content:center}.where{margin-bottom:.6em;text-align:center}.name{font-size:30px}
  .pad{gap:4px;padding:0}.room{container-type:normal}.board{grid-template-columns:minmax(0,1fr) minmax(0,30%) minmax(0,1fr)}.drawing{align-self:center}.row{min-height:1.9em}.says{min-height:2.9em;font-size:.9em}footer{display:none}
}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const CROSS =
    '<svg class="cross" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const arrow = (by: number) =>
    `<svg class="arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="${
        by < 0 ? "M7.6 2.2L3.8 6l3.8 3.8" : "M4.4 2.2L8.2 6l-3.8 3.8"
    }"/></svg>`;

/** From the top, where the picture has no place for a button's label. */
const DOWN = [
    "trigger",
    "bumper",
    "button-select",
    "button-start",
    "dpad-up",
    "button-y",
    "dpad-left",
    "button-b",
    "dpad-down",
    "button-a",
    "dpad-right",
    "button-x",
    "stick",
    "stick-press",
];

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
    const running = runRow(map);
    let layout = options.layout ?? {};
    const own = (one: PadLayout) => choiceOf(map, choices, one) < 0;
    /** The player's own, kept while another one is in use. */
    const kept = `${options.game}:own`;
    let custom = options.game ? storedLayout(kept, map) : null;
    if (own(layout)) custom = layout;
    else if (custom && !own(custom)) custom = null;

    /** The layouts to flip through. */
    const offered = () => [
        ...choices,
        ...(custom ? [{ label: say("Custom"), layout: custom }] : []),
    ];
    const inUse = () => {
        const index = choiceOf(map, choices, layout);
        return index < 0 ? choices.length : index;
    };

    let page = 0;
    /** What is in focus: `layout`, `run`, or a row by its button's name. */
    let at = "layout";
    /** Which way the last flip went. */
    let flipped = 1;
    /** The row that is getting another button. */
    let picked = "";
    let says: Says = [];
    let alive = true;

    const host = doc.createElement("div");
    host.className = `oncyber-pad-remap ${options.className ?? ""}`.trim();
    host.setAttribute("data-pad-remap", "");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style><div class="shade"></div><div class="panel" role="dialog" aria-modal="true" tabindex="-1">
<button type="button" class="done"></button>
<div class="top"><p class="where"></p>
<div class="layout" data-spot="layout" role="group"><button type="button" class="flip" data-by="-1" tabindex="-1"></button><b class="name" role="status"></b><button type="button" class="flip" data-by="1" tabindex="-1"></button></div>
<div class="keys"><small></small><button type="button" class="run" data-spot="run" tabindex="-1"><span></span><i></i><i></i></button></div></div>
<div class="pad"><div class="tabs" role="tablist"></div><div class="room"><div class="board"><div class="labels left"></div><div class="drawing"></div><div class="labels right"></div></div></div><div class="says" role="status"><strong></strong><span></span></div></div>
<footer></footer></div>`;
    const find = <T extends Element = HTMLElement>(selector: string) =>
        root.querySelector(selector) as T;
    const panel = find(".panel"),
        layoutLine = find(".layout"),
        nameBox = find(".name"),
        runLine = find(".run"),
        tabs = find(".tabs"),
        board = find(".board"),
        drawing = find(".drawing"),
        foot = find("footer"),
        done = find(".done");
    const boxes = { left: find(".left"), right: find(".right") };
    panel.setAttribute("aria-label", say("Controller buttons"));
    layoutLine.setAttribute("aria-label", say("Layout"));
    for (const text of [options.name, say("Controller buttons")])
        if (text) add(find(".where"), "span").textContent = text;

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
        ...group().rows,
        ...(picked
            ? group().free.map((button) => ({ button, label: "" }))
            : []),
    ];
    const rowOf = (name: string) =>
        rows().find(({ button }) => button === name);
    const nowFor = (row: PadRow, on = layout) =>
        row.fixed ? row.button : padButtonNow(row.button, group().id, on);
    /** "Short pass, Call for ball" is a short pass where there is no room. */
    const short = (row: PadRow) => row.label.split(", ")[0];

    let leads: Record<string, PadLead> | null = null;
    const placeOf = (button: string): Pick<PadLead, "side" | "down"> =>
        leads?.[button] ?? {
            side: /^(left|dpad|button-select)/.test(button) ? "left" : "right",
            down: DOWN.indexOf(button.replace(/^(left|right)-/, "")),
        };
    /** The rows on one side, from the top. */
    const column = (side: string) =>
        rows()
            .map((row) => ({ row, place: placeOf(nowFor(row)) }))
            .filter(({ place }) => place.side === side)
            .sort((a, b) => a.place.down - b.place.down);
    /**
     * The rows here that make the layout in use what it is: those the
     * layouts put on different buttons, or those the player has moved.
     */
    const differing = () => {
        if (!choices[inUse()]) {
            // Running has a line of its own.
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
    /** The rows that what is in focus is about. */
    const about = (): string[] =>
        (at === "layout"
            ? differing()
            : at === "run"
            ? group().rows.filter((row) => RUN_SIDES.includes(nowFor(row)))
            : []
        ).map(({ button }) => button);

    // ------------------------------------------------------------ drawing

    const parts = new Map<string, HTMLElement>();
    function part(key: string, spot: string, name: string, inside: string) {
        let one = parts.get(key);
        if (!one) {
            one = doc.createElement("button");
            (one as HTMLButtonElement).type = "button";
            one.tabIndex = -1;
            one.className = name;
            one.dataset.spot = spot;
            one.innerHTML = inside;
            parts.set(key, one);
        }
        one.toggleAttribute("data-at", at === spot);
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
    function drawLayout(pad: boolean) {
        const all = offered();
        drawName(all.map(({ label }) => label));
        layoutLine.toggleAttribute("data-at", at === "layout");
        layoutLine.toggleAttribute("data-one", all.length < 2);
        for (const one of layoutLine.querySelectorAll<HTMLElement>(".flip")) {
            const by = Number(one.dataset.by);
            one.style.setProperty("--by", String(by));
            one.setAttribute(
                "aria-label",
                say(by < 0 ? "Previous layout" : "Next layout")
            );
            one.innerHTML =
                arrow(by) +
                (pad ? glyph(by < 0 ? "left-trigger" : "right-trigger") : "");
        }
        const line = find(".keys small");
        line.replaceChildren();
        for (const row of differing().slice(0, 4))
            write(add(line, "span"), [
                { button: nowFor(row) },
                say(short(row)),
            ]);
        runLine.hidden = !running;
        if (!running) return;
        const side = runSide(map, layout);
        const label = short(rowOf(running)!);
        runLine.toggleAttribute("data-at", at === "run");
        runLine.setAttribute("aria-label", label);
        runLine.querySelector("span")!.textContent = label;
        runLine.querySelectorAll("i").forEach((one, i) => {
            one.dataset.side = RUN_SIDES[i];
            one.toggleAttribute("data-on", RUN_SIDES[i] === side);
            write(one, [{ button: RUN_SIDES[i] }]);
        });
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

    function drawRows(flow: boolean, shows: string[]) {
        const pad = !!activePad();
        for (const side of ["left", "right"] as const) {
            const here = column(side);
            const made = here.map(({ row, place }) => {
                const button = nowFor(row);
                const one = part(
                    `${page}:${row.button}`,
                    row.button,
                    "row",
                    '<span class="key"></span><span class="what"></span><small></small>'
                );
                one.dataset.row = row.button;
                one.style.top = flow ? "" : `${place.down * 100}%`;
                one.toggleAttribute("data-picked", picked === row.button);
                one.toggleAttribute("data-fixed", !!row.fixed);
                one.toggleAttribute("data-free", !row.label);
                one.toggleAttribute("data-shown", shows.includes(row.button));
                write(one.querySelector(".key")!, [{ button }]);
                one.querySelector(".what")!.textContent = row.label
                    ? say(row.label)
                    : say("Not used");
                one.querySelector("small")!.textContent = row.hold
                    ? say("Hold")
                    : "";
                return one;
            });
            // Side by side with the picture, what swaps glides past.
            const declared = rows().map(({ button }) => button);
            const order = (one: HTMLElement) =>
                declared.indexOf(one.dataset.row ?? "");
            fill(
                boxes[side],
                flow ? made : made.sort((a, b) => order(a) - order(b))
            );
        }
        board.toggleAttribute("data-shows", shows.length > 0);

        // Under the picture: what the label itself has no room for.
        const row = rowOf(at);
        const asks = !!picked && at === picked;
        const note = says.length ? says : noteOf(row);
        const words = asks
            ? [say(pad ? "Press the button you want" : "Choose where it goes")]
            : note;
        write(
            find(".says strong"),
            row?.label && words.length ? [say(row.label)] : []
        );
        write(find(".says span"), words);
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

    function draw() {
        if (!alive) return;
        const family = currentFamily();
        const pad = !!activePad();
        if (drawing.dataset.family !== family) {
            drawing.dataset.family = family;
            leads = padLeads(family);
            drawing.innerHTML = padPicture(family).replace(
                /<\/svg>$/,
                `<g class="leads">${leads ? padLeadLines(leads) : ""}</g></svg>`
            );
        }
        const flow =
            !leads ||
            globalThis.innerWidth <= 760 ||
            globalThis.innerHeight <= 480;
        panel.toggleAttribute("data-flow", flow);
        panel.toggleAttribute("data-picking", !!picked);
        const shows = about();
        drawLayout(pad);
        drawTabs(pad);
        drawRows(flow, shows);

        const on = rowOf(at);
        const from = rowOf(picked);
        const used = new Set(group().rows.map((row) => nowFor(row)));
        const bright = new Set(
            group()
                .rows.filter(({ button }) => shows.includes(button))
                .map((row) => nowFor(row))
        );
        // A stick is drawn as the button it also is.
        const names = (one: Element) => {
            const name = one.getAttribute("data-pad-button") ?? "";
            return [name, name.replace(/-press$/, "")];
        };
        for (const one of drawing.querySelectorAll("[data-pad-button]")) {
            const is = names(one);
            one.toggleAttribute(
                "data-used",
                is.some((name) => used.has(name))
            );
            one.toggleAttribute(
                "data-on",
                (!!on && is.includes(nowFor(on))) ||
                    is.some((name) => bright.has(name))
            );
            one.toggleAttribute(
                "data-picked",
                !!from && is.includes(nowFor(from))
            );
        }
        drawing.toggleAttribute("data-shows", shows.length > 0);
        for (const one of drawing.querySelectorAll("[data-lead]")) {
            const name = one.getAttribute("data-lead") ?? "";
            one.toggleAttribute("data-used", used.has(name));
            one.toggleAttribute("data-shown", bright.has(name));
            one.toggleAttribute(
                "data-on",
                (!!on && nowFor(on) === name) || bright.has(name)
            );
        }

        // The way out, with the button that does it.
        done.innerHTML = pad ? glyph("button-b") : CROSS;
        done.setAttribute("aria-label", say("Done"));
        done.title = say("Done");
        const hint = (button: string, text: string) =>
            write(add(foot, "span"), [{ button }, say(text)]);
        foot.replaceChildren();
        if (!pad) return;
        if (picked && at === picked) hint(nowFor(rowOf(picked)!), "Keep it");
        else {
            hint("button-a", picked ? "Swap" : "Change");
            hint("button-b", picked ? "Cancel" : "Done");
        }
    }

    // ------------------------------------------------------------- doing

    function change(next: PadLayout) {
        layout = next;
        if (own(layout)) {
            custom = layout;
            if (options.game) storeLayout(kept, custom);
        }
        options.onChange(layout);
        draw();
    }
    function to(spot: string | undefined) {
        if (!spot || spot === at) return;
        at = spot;
        says = [];
        void rumble("tap");
        draw();
    }
    function turn(by: number) {
        const next = (page + by + map.groups.length) % map.groups.length;
        if (picked || next === page) return;
        page = next;
        says = [];
        panel.setAttribute("data-in", "");
        // The same button there, or back to the top.
        if (at !== "run" && (rowOf(at)?.fixed ?? true)) at = "layout";
        void rumble("tap");
        draw();
    }
    /** Exchanges the picked row with a button, and stays on the row. */
    function swap(button: string) {
        const row = rowOf(picked)!;
        const from = nowFor(row, layout);
        const other = rowOf(rowOn(group(), layout, button) ?? "");
        at = picked;
        picked = "";
        says = [];
        if (from === button) return draw();
        void rumble("select");
        if (other?.label)
            says = [
                `${say(other.label)} ${say("is now on")} `,
                { button: from },
            ];
        change(swapButtons(map, layout, group().id, from, button));
    }
    /** On to the next layout or the one before, which is in use at once. */
    function flip(by: number) {
        const all = offered();
        says = [];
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
        says = [];
        if (at === "layout") return flip(1);
        if (at === "run")
            return runTo(
                RUN_SIDES.find((side) => side !== runSide(map, layout))!
            );
        const row = rowOf(at);
        if (!row) return;
        if (row.fixed) return keep(row.button);
        if (picked) return swap(nowFor(row));
        picked = at;
        void rumble("tap");
        draw();
    }
    function runTo(side: string) {
        void rumble("select");
        change(runOn(map, layout, side));
    }
    function back() {
        if (!picked) return close();
        at = picked;
        picked = "";
        void rumble("back");
        draw();
    }
    function move(direction: Direction) {
        says = [];
        const row = rowOf(at);
        const down = direction === "down" ? 1 : direction === "up" ? -1 : 0;
        const able = (side: string) =>
            column(side).filter((one) => !one.row.fixed);
        /** The one across, on the same height or nearly. */
        const across = (side: string, height: number) =>
            able(side).sort(
                (a, b) =>
                    Math.abs(a.place.down - height) -
                    Math.abs(b.place.down - height)
            )[0]?.row.button;
        // Over the controller: up and down between them, left and right
        // changes them.
        const top = running ? ["layout", "run"] : ["layout"];
        if (!row) {
            const by = direction === "right" ? 1 : -1;
            if (down)
                to(
                    top[top.indexOf(at) + down] ??
                        (down > 0
                            ? across("left", 0) ?? across("right", 0)
                            : undefined)
                );
            else if (at === "layout") flip(by);
            else if (RUN_SIDES[by < 0 ? 0 : 1] !== runSide(map, layout))
                runTo(RUN_SIDES[by < 0 ? 0 : 1]);
            return;
        }
        const place = placeOf(nowFor(row));
        if (!down) {
            if (direction !== place.side) to(across(direction, place.down));
            return;
        }
        const list = able(place.side);
        const index = list.findIndex((one) => one.row.button === at) + down;
        to(
            index < 0 && !picked ? top[top.length - 1] : list[index]?.row.button
        );
    }
    /** Says that a button stays where it is. */
    function keep(button: string) {
        const row = rows().find((one) => one.fixed && one.button === button);
        says = [
            { button },
            ` ${row ? `${say(row.label)} ` : ""}${say("stays where it is")}`,
        ];
        void rumble("deny");
        draw();
    }
    /** A button of the controller: the picked one's new place, or its row. */
    function pressed(button: string) {
        const name = rowOn(group(), layout, button);
        if (!name) return keep(button);
        if (picked) return swap(button);
        if (rowOf(name)) return to(name);
        says = [{ button }, ` ${say("Not used")}`];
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
        const part = (event.target as Element).closest<HTMLElement>(
            "[data-side], [data-by]"
        );
        const { side, by } = part?.dataset ?? {};
        at = spot.dataset.spot ?? at;
        if (picked && !rowOf(at)) picked = "";
        if (by) flip(Number(by));
        else if (side) {
            says = [];
            if (side === runSide(map, layout)) draw();
            else runTo(side);
        } else press();
    });
    // What is under the mouse is what a press would do.
    panel.addEventListener("pointermove", (event) => {
        if (event.pointerType === "touch") return;
        const spot = spotOf(event)?.dataset?.spot;
        if (!spot || (picked && !rowOf(spot)) || rowOf(spot)?.fixed) return;
        to(spot);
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
            // Just picked, it goes to whatever is pressed next. Moved on to
            // another row, A and B do what they do in every menu.
            const asks = picked && picked === at;
            const moves = !!rowOn(group(), layout, name);
            if (asks && (moves || name !== "button-b")) pressed(name);
            else if (name === "button-a") press();
            else if (name === "button-b") back();
            else if (!picked && pages && name.endsWith("-bumper"))
                turn(name === "right-bumper" ? 1 : -1);
            else if (
                !picked &&
                offered().length > 1 &&
                name.endsWith("-trigger")
            )
                flip(name === "right-trigger" ? 1 : -1);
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
