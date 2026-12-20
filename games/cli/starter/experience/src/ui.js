// %NAME%'s interface: a title card for direct visits, and on the roof a
// sign with the place's name and the golden hour's timer, whose sun sinks
// as the light goes. The game tells it what is true; it draws it.
import {
    enter,
    installSprings,
    meter,
    pop,
    setState,
} from "@oncyber/game-ui/juice";
import css from "./ui.css?inline";

const SUN = `<svg class="sun-icon" viewBox="0 0 44 44" aria-hidden="true">
    <defs><clipPath id="rt-sky"><rect x="0" y="0" width="44" height="30"/></clipPath></defs>
    <g clip-path="url(#rt-sky)"><circle class="disc" cx="22" cy="20" r="10" fill="var(--sun)"/></g>
    <rect x="4" y="30" width="36" height="3" rx="1.5" fill="var(--rose)"/>
    <rect x="8" y="34" width="10" height="8" fill="var(--plum-1)"/>
    <rect x="22" y="36" width="14" height="6" fill="var(--plum-1)"/>
</svg>`;

const MARKUP = `
<section class="screen" id="title">
    <div class="title" data-hud="title-card">
        ${SUN}
        <h1 id="title-name"></h1>
        <p>A rooftop at sunset. Walk around with your friends.</p>
        <button id="title-go">Step onto the roof</button>
    </div>
</section>
<div class="hud" id="hud">
    <div id="sign" data-hud="sign" data-state="gold">
        ${SUN}
        <div>
            <div class="name" id="sign-name"></div>
            <div class="label" id="sign-label">Golden hour</div>
        </div>
        <b class="time" id="sign-time">0:00</b>
    </div>
    <div id="buttons" data-hud="buttons">
        <button class="quiet" id="camera" hidden>View</button>
        <button class="quiet" id="avatar" hidden>Avatar</button>
        <button class="quiet" id="lobby">Lobby</button>
    </div>
</div>`;

const clock = (s) => {
    const t = Math.max(0, Math.ceil(s));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export function createUi({ signal, name = "", actions = {} }) {
    for (const old of document.querySelectorAll("#ui, style[data-ui]"))
        old.remove();
    const style = document.createElement("style");
    style.dataset.ui = "";
    style.textContent = css;
    const root = document.createElement("div");
    root.id = "ui";
    root.innerHTML = MARKUP;
    document.head.append(style);
    document.body.append(root);
    installSprings(root);
    const $ = (s) => root.querySelector(s);
    $("#title-name").textContent = name;
    $("#sign-name").textContent = name;
    for (const [sel, action] of [
        ["#title-go", "enter"],
        ["#lobby", "lobby"],
        ["#avatar", "avatar"],
        ["#camera", "camera"],
    ])
        $(sel).addEventListener("click", () => actions[action]?.(), { signal });

    const sunLevel = meter($("#hud .sun-icon"));
    let phase = "";
    let shown = "";
    return {
        screen(next) {
            document.body.dataset.screen = next;
            $("#title").classList.toggle("show", next === "title");
            $("#hud").classList.toggle("show", next === "arrival");
            if (next === "title") enter($("#title .title"), { from: "below" });
            if (next === "arrival") enter($("#sign"), { from: "above" });
        },
        /** left: seconds of light left, share: 0 to 1, night: the sun is down. */
        golden(left, share, night) {
            const next = night ? "night" : share < 0.2 ? "last" : "gold";
            const text = night ? clock(left) : clock(left);
            if (text !== shown) {
                shown = text;
                $("#sign-time").textContent = text;
            }
            sunLevel(night ? 0 : share);
            if (next !== phase) {
                phase = next;
                setState($("#sign"), next);
                $("#sign-label").textContent =
                    next === "night"
                        ? "Next golden hour"
                        : next === "last"
                        ? "Last light"
                        : "Golden hour";
                pop($("#sign"));
            }
        },
        camera(on) {
            $("#camera").hidden = !on;
        },
        avatar(on) {
            $("#avatar").hidden = !on;
        },
        lobby(on) {
            $("#lobby").hidden = !on;
        },
        dispose() {
            root.remove();
            style.remove();
        },
    };
}
