import { commerceTokens as commerce } from "../../../../styles/tokens/commerce";
import { creator, oncyber } from "./sepolia/payouts";
import { exampleVisitor, routeMoment } from "./routing";
import { printTicket } from "../../../../../games/runtime/src/momentPrint";
import { commerceSidebar } from "../commerceSidebar";

export const css =
    commerceSidebar("dialog.oc-moment") +
    `
.oc-moment .result { align-items: baseline; flex-wrap: wrap; gap: 4px 12px; }
.oc-moment .result strong { font-size: 16px; }
.oc-moment .result small { display: block; margin-top: 2px; }
.oc-moment .destination {
    border: 1px solid var(--oc-line);
    border-radius: var(--oc-radius-control);
    padding: 13px 14px;
}
.oc-moment .destination .row { flex-wrap: wrap; gap: 4px 8px; }
.oc-moment .destination .row + .row { margin-top: 12px; }
.oc-moment .destination code { color: var(--oc-secondary); }
.oc-moment details { margin-top: 12px; }
.oc-moment details summary { cursor:pointer; }
.oc-moment details small { display:block; margin-top:12px; }
.oc-moment details code { overflow-wrap:anywhere; }
.oc-moment .notice { margin-top: 12px; }
.oc-moment .actions { display: flex; flex-wrap: wrap; gap: 8px; }
.oc-moment .actions button {
    flex: 1 1 auto;
    border: 1px solid var(--oc-line-strong);
    color: var(--oc-ink);
    background: transparent;
}
.oc-moment .actions button:hover { background: var(--oc-surface); }
.oc-moment .actions button.primary { color: var(--oc-panel); background: var(--oc-ink); }
.oc-moment .actions button.primary:hover { background: ${commerce.primaryHover}; }
`;

export function showMoment(
    frame: ImageBitmap,
    result: { score: number; cans: number },
    close: () => void,
    cover?: string
) {
    const dialog = document.createElement("dialog");
    dialog.className = "oc-moment";
    dialog.setAttribute("aria-label", "Collect your Moment");
    function add<K extends keyof HTMLElementTagNameMap>(
        parent: HTMLElement,
        tag: K,
        text = "",
        cls = ""
    ) {
        const el = document.createElement(tag);
        el.textContent = text;
        el.className = cls;
        parent.append(el);
        return el;
    }
    add(dialog, "style", css);
    const head = add(dialog, "header");
    add(head, "h2", "Collect your Moment");
    const exit = add(head, "button", "", "icon");
    exit.setAttribute("aria-label", "Back to the gallery");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", "M6 6l12 12M6 18 18 6");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.75");
    path.setAttribute("stroke-linecap", "round");
    svg.append(path);
    exit.append(svg);
    exit.onclick = close;

    // Only the host supplies cover art. The visitor's print stays on the
    // 3D mesh. Recompose an off-DOM copy for the optional local download.
    const canvas = document.createElement("canvas");
    printTicket(canvas, frame, result.score, result.cans);
    const body = add(dialog, "div", "", "body");
    if (
        cover &&
        /^\/(?:game-media|game-builds)\/[a-zA-Z0-9_/-]+\.(?:webp|jpg|png)$/.test(
            cover
        )
    ) {
        const image = add(body, "img", "", "cover");
        image.alt = "";
        image.onerror = () => image.remove();
        image.src = cover;
    }
    const summary = add(body, "section");
    add(summary, "h3", "Luna Luna · 1987");
    const line = add(summary, "div", "", "row result");
    const booth = add(line, "div");
    add(booth, "strong", "Schießbude");
    add(booth, "small", result.cans === 1 ? "1 can" : result.cans + " cans");
    add(line, "strong", result.score.toLocaleString("en-US") + " pts");

    const terms = add(body, "section");
    add(terms, "h3", "Sepolia test mint");
    add(terms, "strong", "$2 equivalent + network gas");
    add(
        terms,
        "p",
        "Creator $1.96 (98%) · Oncyber $0.04 (2%). The receiving wallet would pay in test ETH."
    );
    const beneficiaries = add(terms, "details");
    add(beneficiaries, "summary", "Payout addresses");
    for (const [label, address] of [
        ["Creator · rayan.eth", creator],
        ["Oncyber", oncyber],
    ]) {
        add(beneficiaries, "small", label);
        add(beneficiaries, "code", address);
    }
    const account = add(body, "section");
    add(account, "h3", "Test account");
    const choices = add(account, "div", "", "choices");
    choices.setAttribute("role", "radiogroup");
    choices.setAttribute("aria-label", "Test account");
    const accounts = ["Google", "Linked wallet"].map((name, index) => {
        const label = add(choices, "label");
        const input = add(label, "input");
        input.type = "radio";
        input.name = "moment-account";
        input.value = index ? "linked" : "google";
        input.checked = index === 0;
        input.onchange = review;
        add(label, "span", name);
        return input;
    });
    const delivery = add(body, "section");
    add(delivery, "h3", "Delivery");
    const details = add(delivery, "div", "", "destination");
    const status = add(delivery, "p", "", "notice");
    status.setAttribute("role", "status");
    const footer = add(dialog, "footer");
    add(footer, "small", "Sepolia simulation · No upload, transaction or fee.");
    const actions = add(footer, "div", "", "actions");
    const save = add(actions, "button", "Save PNG");
    save.onclick = () => {
        const link = document.createElement("a");
        link.href = canvas.toDataURL("image/png");
        link.download = "luna-luna-gallery-" + result.score + ".png";
        link.click();
    };
    const action = add(actions, "button", "Simulate mint", "primary");
    function review() {
        const route = routeMoment(exampleVisitor(accounts[1].checked));
        details.replaceChildren();
        const row = (label: string, value: string) => {
            const line = add(details, "div", "", "row");
            add(line, "span", label);
            add(line, "code", value.slice(0, 6) + "…" + value.slice(-4)).title =
                value;
        };
        row(route.forward ? "Mint to Privy" : "Keep in Privy", route.mintTo);
        if (route.forward) row("Then send to parent", route.recipient);
        status.textContent = route.forward
            ? "Your Moment would go from Privy to your verified parent wallet."
            : "Your Moment would stay in the embedded wallet for your Google account.";
        action.onclick = () => {
            status.textContent = route.forward
                ? "Simulation complete. The parent wallet would own this Moment."
                : "Simulation complete. The Privy wallet would own this Moment.";
            accounts.forEach((input) => {
                input.disabled = true;
            });
            action.textContent = "Back to gallery";
            action.onclick = close;
            body.scrollTop = body.scrollHeight;
        };
    }
    review();
    dialog.onkeydown = (event) => event.stopPropagation();
    dialog.oncancel = (e) => {
        e.preventDefault();
        close();
    };
    dialog.onclick = (e) => {
        if (e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
        )
            close();
    };
    dialog.onclose = close;
    document.body.append(dialog);
    try {
        dialog.showModal();
    } catch (error) {
        dialog.remove();
        throw error;
    }
    return () => {
        dialog.onclose = null;
        dialog.close();
        dialog.remove();
        canvas.width = canvas.height = 0;
    };
}
