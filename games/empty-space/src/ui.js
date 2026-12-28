// The interface: what is on the screen, over the 3D view. The game calls it
// with what is true (`ui.screen("arrival")`, `ui.score(3)`) and hears what
// was pressed through callbacks; only this file touches the page. The parts
// are in ui.html and the look in ui.css, imported here so that a live draft
// brings all three (docs/games/interface.md).
import css from "./ui.css?inline";
import markup from "./ui.html?raw";

export function createUi() {
    // A live draft makes the game again in the same page: the version
    // before it leaves its interface behind.
    for (const old of document.querySelectorAll("#ui, style[data-ui]"))
        old.remove();
    const style = document.createElement("style");
    style.dataset.ui = "";
    style.textContent = css;
    const root = document.createElement("div");
    root.id = "ui";
    root.innerHTML = markup;
    document.head.append(style);
    document.body.append(root);
    return {
        /** Which screen the game is on: "boot", then "arrival". */
        screen(next) {
            document.body.dataset.screen = next;
        },
        dispose() {
            root.remove();
            style.remove();
        },
    };
}
