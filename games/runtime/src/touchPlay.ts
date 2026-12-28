// A thumb can land beside a button or drift onto the HUD. Protect the
// play area only while the pad is in use. Chat and editing stay native.
const selectable =
    'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],dialog,[role="dialog"],[data-game-overlay="chat"],[data-chat-place],[data-oncyber-menu]';

export const touchPlayStyle = `
[data-oncyber-touch-play],[data-oncyber-mobile],[data-oncyber-mobile] *{
    -webkit-user-select:none;user-select:none;-webkit-touch-callout:none;
}
[data-oncyber-touch-play] :is(${selectable}){
    -webkit-user-select:text;user-select:text;-webkit-touch-callout:default;
}`;

export function guardTouchPlay(area: HTMLElement) {
    let playing = false;
    const prevent = (event: Event) => {
        const target = event.target as Node;
        const element =
            target instanceof Element ? target : target.parentElement;
        if (!element?.closest(selectable)) event.preventDefault();
    };
    return (active: boolean) => {
        if (active === playing) return;
        playing = active;
        area.toggleAttribute("data-oncyber-touch-play", active);
        for (const type of ["selectstart", "contextmenu", "dragstart"]) {
            if (active) area.addEventListener(type, prevent);
            else area.removeEventListener(type, prevent);
        }
    };
}
