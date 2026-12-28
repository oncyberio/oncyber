import {
    clearGlassTokens as glass,
    mobilePadTokens as t,
} from "../../../frontend/styles/tokens/glass.ts";
import { JOG_RADIUS } from "./mobilePad.ts";
import { mobileGlassQuery } from "./mobileGlass.ts";
import { touchPlayStyle } from "./touchPlay.ts";

// On the front elevation, the diamond radius is about 60 units to a 55
// unit button. Preserve those local distances. In landscape the reference
// grip opens up, leaving a wider playing field between the thumbs.
export const padUnit =
    "clamp(.72px,min(.12vw,.26dvh,calc((100dvh - var(--oncyber-safe-top,0px) - var(--oncyber-safe-bottom,0px)) / 340)),1.1px)";
export const padGeometry = `
    --u:${padUnit};
    --bar:max(env(safe-area-inset-bottom,0px),var(--oncyber-safe-bottom,0px));
    --home:max(calc(77 * var(--u)),calc(var(--bar) + var(--base)/2 + 4px));
    --face:max(44px,calc(55 * var(--u)));
    --orbit:max(43px,calc(60 * var(--u)));
    --base:calc(124 * var(--u));
    --edge:min(13vw,calc(108 * var(--u)));
    --inward:calc(99 * var(--u) + clamp(0px,calc(var(--bar) - 21px),47px));
    --clearance:max(calc(96 * var(--u) + 7px), calc(var(--orbit) + var(--face) * .5 + 7px));
    --safe-left:max(env(safe-area-inset-left,0px),var(--oncyber-safe-left,0px));
    --left:max(var(--edge),calc(var(--safe-left) + var(--clearance)));
    --safe-right:max(env(safe-area-inset-right,0px),var(--oncyber-safe-right,0px));
    --right:max(var(--edge),calc(var(--safe-right) + var(--clearance)));
    --axis:calc(var(--home) + 107 * var(--u));
    --top:max(86px,calc(env(safe-area-inset-top,0px) + 23px),calc(var(--oncyber-safe-top,0px) + 22px),calc(100dvh - var(--axis) - 127 * var(--u)));
`;
export const compactPadGeometry = `--top:88px;--axis:min(calc(var(--home) + 113 * var(--u)),calc(100dvh - 184px))`;
export const shortPadGeometry = `--u:.72px;--top:80px;--axis:calc(100dvh - 166px)`;
export const portraitPadGeometry = `--u:.74px;--left:23vw;--right:23vw;--inward:calc(126 * var(--u));--axis:calc(var(--home) + 119px);--top:calc(100dvh - var(--axis) - 100px);--menu-x:calc(var(--right) + 46px);--menu-y:calc(var(--axis) + 26px)`;
const sprintBand = Math.round((1 - JOG_RADIUS) * 50);

export const mobileStyle = `
${touchPlayStyle}
/* Opt-in for one player detail. The left corner holds Start.
   Keep the game's own type, colours and layout outside phone landscape.
   Fixed, because the game's HUD box may already keep the safe area.
   A page with a header leaves no strip above the shoulder buttons, so
   there the detail stands beside them. */
@media (pointer:coarse) and (orientation:landscape) {
    [data-hud][data-oncyber-hud="player"] {
        --beside:clamp(0px,calc((var(--oncyber-safe-top,0px) - 48px) * 99),155px);
        position:fixed;
        top:max(12px,calc(env(safe-area-inset-top,0px) + 6px),calc(var(--oncyber-safe-top,0px) + 8px));
        right:calc(max(16px,calc(env(safe-area-inset-right,0px) + 6px),calc(var(--oncyber-safe-right,0px) + 12px)) + var(--beside));
        left:auto;
        bottom:auto;
    }
}
[data-oncyber-mobile]{
    ${padGeometry}
    position:fixed;inset:0;width:100dvw;height:100dvh;z-index:2147483000;pointer-events:none;
    color:${t.ink};font:500 12px/1.1 ${t.font};
}
[data-oncyber-mobile] *,[data-oncyber-mobile] *:before,[data-oncyber-mobile] *:after{
    box-sizing:border-box;-webkit-tap-highlight-color:transparent
}
[data-oncyber-mobile][hidden],[data-oncyber-mobile] [hidden]{display:none!important}
[data-oncyber-mobile] button{
    position:absolute;pointer-events:auto;touch-action:none;isolation:isolate;
    display:flex;align-items:center;justify-content:center;gap:2px;
    margin:0;padding:0;border-radius:50%;border:0;appearance:none;-webkit-appearance:none;
    color:inherit;font:inherit;text-transform:none;letter-spacing:normal;text-shadow:${
        glass.textShadow
    };
    background:${t.face};box-shadow:${glass.rim};cursor:pointer;
}
[data-oncyber-mobile] button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
[data-oncyber-mobile][data-isolated] [data-key=stick]{display:none}
[data-oncyber-mobile] button [data-glyph]{display:grid;place-items:center;pointer-events:none;line-height:1}
[data-oncyber-mobile] [data-glyph] svg{display:block;overflow:visible;font-size:36px;max-width:100%;filter:${
    glass.mark
}}
[data-oncyber-mobile] [data-glyph] svg>circle:first-child,
[data-oncyber-mobile] [data-glyph] svg>rect:first-child{display:none}
[data-oncyber-mobile] button:before{content:"";position:absolute;inset:1px;border-radius:inherit;pointer-events:none;
    background:radial-gradient(ellipse 75% 50% at 26% 0%,${
        glass.light.near
    });opacity:.7;z-index:-1}
[data-oncyber-mobile] [data-key="face"]{
    bottom:calc(var(--face-axis,var(--axis)) - var(--face)*.5 + var(--oy)*var(--orbit));
    right:calc(var(--face-right,var(--right)) - var(--face)*.5 + var(--ox)*var(--orbit));
    width:var(--face);height:var(--face)
}
[data-oncyber-mobile] [data-key="face"] [data-glyph] svg{
    font-size:calc(.86 * var(--face));stroke-width:1.45
}
/* Keep the shoulder glass inset within the full touch target. */
[data-oncyber-mobile] [data-key=shoulder]{
    --key-width:max(72px,calc(81 * var(--u)));
    --pair-step:calc(var(--key-width) + 7px);
    --pair-left:max(12px,calc(var(--left) - 92 * var(--u)));
    --pair-right:max(12px,calc(var(--right) - 92 * var(--u)));
    top:calc(var(--top) - 22px);width:var(--key-width);height:44px;
    border-radius:24px;background:transparent;box-shadow:none;
    gap:4px;padding:0 4px
}
[data-oncyber-mobile] [data-key=shoulder]:before{
    inset:3px 0;opacity:1;background:${glass.plain};box-shadow:${glass.rim}
}
[data-oncyber-mobile] [data-key=shoulder] [data-glyph]{
    flex:none;font-size:clamp(13px,calc(14 * var(--u)),16px);font-weight:650;letter-spacing:-.02em
}
[data-oncyber-mobile] [data-shoulder-action]{
    min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;pointer-events:none;
    font-size:clamp(11px,calc(12 * var(--u)),13px);font-weight:550;letter-spacing:-.02em
}
[data-oncyber-mobile] [data-shoulder-action]:empty{display:none}
[data-oncyber-mobile] [data-key=shoulder][data-oncyber-down]:before{background:${
    t.pressed
}}
[data-oncyber-mobile] [data-pad-key="left-trigger"]{left:var(--pair-left)}
[data-oncyber-mobile] [data-pad-key="left-bumper"]{left:calc(var(--pair-left) + var(--pair-step))}
[data-oncyber-mobile] [data-pad-key="right-trigger"]{right:var(--pair-right)}
[data-oncyber-mobile] [data-pad-key="right-bumper"]{right:calc(var(--pair-right) + var(--pair-step))}
[data-oncyber-mobile] [data-key="aux"]{
    height:44px;min-width:44px;bottom:calc(var(--axis) + var(--orbit) - 22px);padding:0 9px;border-radius:26px;
    flex-direction:column;gap:0
}
[data-oncyber-mobile] [data-pad-key="button-select"]{left:calc(var(--left) + 78 * var(--u))}
[data-oncyber-mobile] [data-key="aux"] svg{font-size:25px}
[data-oncyber-mobile] [data-key="stick"]{
    width:var(--base);height:var(--base);
    bottom:calc(var(--home) - var(--base)/2);border-radius:50%;background:${
        t.plate
    };
    box-shadow:inset 0 0 0 1px ${t.rim};overflow:visible;
}
[data-oncyber-mobile] [data-pad-key="left"]{left:min(calc(50vw - var(--base) - 30px),calc(var(--left) + var(--inward) - var(--base)/2))}
/* A thumb can land just past the rim. Keep the pickup area circular and
   on the button itself so the game still gets taps outside this grip. */
[data-oncyber-mobile] [data-pad-key="left"]:after{
    content:"";position:absolute;inset:clamp(-24px,-16%,-14px);border-radius:inherit;pointer-events:auto
}
[data-oncyber-mobile] [data-key="stick"]:before{inset:11%;background:transparent;border:1px solid ${
    t.rim
}}
/* Only shrink the artwork. The button bounds define touch and swipe range. */
[data-oncyber-mobile] [data-pad-key="right"]{
    right:min(calc(50vw - var(--base) - 30px),calc(var(--right) + var(--inward) - var(--base)/2));
    background:transparent;box-shadow:none;--knob-size:max(44px,43%)
}
[data-oncyber-mobile] [data-pad-key="right"]:before{
    inset:14%;background:${t.plate};opacity:1
}
[data-oncyber-mobile] [data-key="stick"] [data-oncyber-stick-knob]{
    display:grid;place-items:center;pointer-events:none;position:relative;
    width:var(--knob-size,60%);height:var(--knob-size,60%);border-radius:50%;background:${
        t.face
    };box-shadow:${glass.rim};
    transform:translate(calc(var(--dx,0) * 64%),calc(var(--dy,0) * 64%));
}
[data-oncyber-mobile] [data-key="stick"] [data-oncyber-stick-knob]:before{
    content:"";position:absolute;border:1px solid ${
        t.rim
    };border-radius:50%;inset:13%;
}
[data-oncyber-mobile] [data-oncyber-stick-knob] span{opacity:.83;font-size:11px;font-weight:600}
[data-oncyber-mobile][data-sprint] [data-pad-key="left"]:before{
    inset:${sprintBand}%;border:1px dashed ${t.inner};opacity:1
}
[data-oncyber-mobile] [data-sprint-ring]{
    --band:calc(var(--base) * ${sprintBand / 100});
    position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 var(--band) ${
        t.plate
    };pointer-events:none
}
[data-oncyber-mobile] [data-sprint-ring]:after{
    content:"";position:absolute;top:4px;left:calc(50% - 4px);width:8px;height:8px;
    transform:rotate(45deg);border-left:2px solid currentColor;border-top:2px solid currentColor;
}
[data-oncyber-mobile]:not([data-sprint]) [data-sprint-ring]{display:none}
[data-oncyber-mobile][data-running] [data-sprint-ring]{
    color:${t.sprint};box-shadow:inset 0 0 0 2px ${
    t.sprint
},inset 0 0 0 var(--band) ${t.glow},0 0 16px ${t.glow}
}
[data-oncyber-mobile][data-running] [data-pad-key=left] [data-oncyber-stick-knob]{box-shadow:${
    glass.rim
},inset 0 0 0 2px ${t.sprint}}
[data-oncyber-mobile] button[data-oncyber-down]:not([data-key=stick]){color:${
    t.dark
};text-shadow:none}
[data-oncyber-mobile] button[data-oncyber-down]:not([data-key=stick],[data-key=shoulder]){
    background:${t.pressed};box-shadow:inset 0 1px 4px ${t.rim}
}
[data-oncyber-mobile] button[data-oncyber-down] svg{filter:none}
[data-oncyber-mobile] button[data-holding]:after{content:"";position:absolute;inset:-3px;border-radius:inherit;
    background:conic-gradient(${
        t.sprint
    } var(--held),transparent 0);padding:3px;
    mask:linear-gradient(black 0 0) content-box exclude,linear-gradient(black 0 0)}
@media ${mobileGlassQuery}{
    [data-oncyber-mobile]:not([data-lean-ui]) [data-key=face],
    [data-oncyber-mobile]:not([data-lean-ui]) [data-oncyber-stick-knob],
    [data-oncyber-mobile]:not([data-lean-ui]) [data-key=shoulder]:before{
        -webkit-backdrop-filter:blur(4px) saturate(1.4);backdrop-filter:blur(4px) saturate(1.4)
    }
    /* A stronger tint keeps text clear over moving signs without blurring the game. */
    [data-oncyber-mobile][data-lean-ui] [data-key=face]:not([data-oncyber-down]),
    [data-oncyber-mobile][data-lean-ui] [data-key=shoulder]:not([data-oncyber-down]):before{
        background-color:${t.tint}
    }
}
/* Reserve the outside grip for the moving thumb. */
@media (orientation:landscape){
    /* Move the diamond as one unit. Keep its outer buttons inside the safe
       area and the top one below the full shoulder hit targets. */
    [data-oncyber-mobile]{
        --reach:calc(var(--orbit) + var(--face)/2);
        --diamond:calc(var(--reach) + 6px);
        --face-right:max(calc(var(--right) - 10 * var(--u)),calc(var(--safe-right) + var(--diamond)));
        /* Leave 32px below the shoulder targets where the safe bottom allows. */
        --face-axis:clamp(calc(max(6px,var(--bar)) + var(--reach)),calc(var(--axis) - 34 * var(--u)),calc(100dvh - var(--top) - 22px - 32px - var(--reach)));
    }
    /* Anchor the grip by width. Browser bars can change the size of the
       artwork without moving the thumb sideways. */
    [data-oncyber-mobile] [data-pad-key="left"]{
        --base:calc(144 * var(--u));
        --grip-radius:calc(72 * clamp(.72px,.12vw,1.1px));
        left:calc(max(24px,var(--safe-left) + 8px) + var(--grip-radius) - var(--base)/2);
        bottom:max(calc(14 * var(--u)),calc(var(--bar) + 4px))
    }
    /* The clear outer 14% of the full stick catches edge touches.
       Only that transparent margin can extend into the bottom inset. */
    [data-oncyber-mobile] [data-pad-key="right"]{
        right:min(calc(50vw - var(--base) - 30px),calc(var(--right) + var(--inward) + 25 * var(--u) - var(--base)/2));
        bottom:max(3px,calc(var(--bar) - 8 * var(--u)))
    }
    [data-oncyber-mobile] [data-pad-key="button-select"]{
        left:var(--left);transform:translateX(-50%)
    }
}
@media (orientation:portrait){
    [data-oncyber-mobile]{${portraitPadGeometry}}
    [data-oncyber-mobile] [data-key=aux]{bottom:calc(var(--axis) + 8px)}
    [data-oncyber-mobile] [data-pad-key=button-select]{left:calc(50vw - 48px)}
    [data-oncyber-mobile] [data-key=shoulder]{
        --key-width:clamp(70px,18vw,84px);--pair-step:calc(var(--key-width) + 5px)
    }
}
@media (orientation:landscape) and (max-height:345px) {
    [data-oncyber-mobile]{${compactPadGeometry}}
    /* On short screens the square and the right stick share a row. */
    [data-oncyber-mobile] [data-pad-key="right"]{
        right:min(calc(50vw - var(--base)/2 - 20px),calc(var(--face-right) + var(--diamond) + 12 * var(--u)))
    }
}
@media (orientation:landscape) and (max-height:293px) {
    [data-oncyber-mobile]{${shortPadGeometry}}
    [data-oncyber-mobile] [data-pad-key="button-select"]{bottom:auto;top:8px;left:calc(var(--left) + 72px)}
    [data-oncyber-mobile] [data-key=shoulder]:before{inset:5px 0}
}
@media (prefers-reduced-transparency:reduce){
    [data-oncyber-mobile] [data-key=shoulder]:not([data-oncyber-down]):before{background:${
        t.dark
    }}
    [data-oncyber-mobile] button:not([data-key=stick],[data-key=shoulder]),[data-oncyber-mobile] [data-oncyber-stick-knob]{background:${
        glass.plain
    }}
}
`;
