// Plan text is data, even when it looks like HTML or a template.
import { enter, installSprings } from "@oncyber/game-ui/juice";
import css from "./ui.css?inline";

export function createUi({ signal, actions }) {
    for (const old of document.querySelectorAll("#ui, style[data-ui]"))
        old.remove();
    const style = document.createElement("style");
    style.dataset.ui = "";
    style.textContent = css;
    const root = document.createElement("div");
    root.id = "ui";
    root.innerHTML = `
        <section class="screen" id="title">
            <div class="title" data-hud="title-card">
                <h1></h1>
                <button id="enter">Step inside</button>
            </div>
        </section>
        <div class="hud" id="hud">
            <button id="ride" data-hud="ride" hidden></button>
            <div id="buttons" data-hud="buttons">
                <button class="quiet" id="camera" hidden>View</button>
                <button class="quiet" id="avatar" hidden>Avatar</button>
                <button class="quiet" id="lobby">Lobby</button>
            </div>
        </div>`;
    document.head.append(style);
    document.body.append(root);
    installSprings(root);
    const get = (selector) => root.querySelector(selector);
    for (const action of ["enter", "camera", "avatar", "lobby", "ride"])
        get("#" + action).addEventListener("click", () => actions[action]?.(), {
            signal,
        });
    return {
        title(name) {
            get("h1").textContent = name;
        },
        screen(next) {
            document.body.dataset.screen = next;
            get("#title").classList.toggle("show", next === "title");
            get("#hud").classList.toggle("show", next === "arrival");
            if (next === "title") enter(get(".title"), { from: "below" });
        },
        ride(label) {
            const button = get("#ride");
            if (button.textContent === label) return;
            button.textContent = label;
            button.hidden = !label;
        },
        camera(on) {
            get("#camera").hidden = !on;
        },
        avatar(on) {
            get("#avatar").hidden = !on;
        },
        lobby(on) {
            get("#lobby").hidden = !on;
        },
        dispose() {
            root.remove();
            style.remove();
        },
    };
}
