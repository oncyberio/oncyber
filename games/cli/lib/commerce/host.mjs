const { players, products, game } = await (await fetch("./room.json")).json();
const $ = (id) => document.getElementById(id);
const dialog = document.querySelector("dialog");
const prefix = "oncyber:game:";
const prices = Object.fromEntries(
    Object.entries(products).map(([id, p]) => [id, p.cents])
);
const names = Object.fromEntries(
    players.map((id, i) => [id, "Player " + (i + 1)])
);
const frames = new Map();
let states, active;
function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}
function button(text, handler) {
    const el = element("button", text);
    el.onclick = handler;
    return el;
}
async function sync(body = {}) {
    const res = await fetch("./ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const data = await res.json();
    if (data.error) throw Error(data.error);
    states = data.states;
    const goal = Object.values(products).find((p) => p.goalCents);
    $("summary").textContent =
        "Publisher " +
        data.payout +
        "¢" +
        (goal
            ? "  ·  " +
              goal.name +
              " " +
              states[players[0]].goal +
              " / " +
              goal.goalCents +
              "¢"
            : "");
    for (const [id, card] of frames) {
        const state = states[id];
        card.balance.textContent =
            state.balance + "¢  ·  " + state.remaining + "¢ allowed";
        card.revoke.disabled = !state.remaining;
        card.receive.textContent = state.receiving
            ? "Receiving on"
            : "Receiving off";
        card.items.textContent =
            Object.entries(state.inventory)
                .map(([key, n]) => products[key].name + " × " + n)
                .join(" · ") || "Inventory empty";
        const last = state.history[0];
        card.last.textContent = last
            ? "Last · " +
              last.action +
              " · " +
              last.cents +
              "¢ · " +
              last.id.slice(0, 8)
            : "";
    }
}
function status(message) {
    $("status").textContent = message;
}
function greet(id) {
    const frame = frames.get(id).frame;
    const post = (kind, extra = {}) =>
        frame.contentWindow.postMessage({ type: prefix + kind, ...extra }, "*");
    post("identity", { name: names[id] });
    post("self", { id });
    post("enter", { arrival: { from: "direct", view: null }, trip: null });
    post("commerce-ready", { prices });
    post("peers", {
        players: players
            .filter((p) => p !== id)
            .map((p, i) => ({
                id: p,
                name: names[p],
                x: i + 1,
                y: 0,
                z: 0,
                h: 0,
            })),
    });
    post("entered");
}
function cancelFor(id) {
    if (active?.player === id && !active.submitted) active.cancel();
}
function mount(id) {
    const card = element("article");
    card.className = "stack";
    const title = element("div");
    title.className = "row";
    const balance = element("strong"),
        items = element("small"),
        last = element("small");
    title.append(element("strong", names[id]), balance);
    const frame = element("iframe");
    frame.title = names[id];
    frame.sandbox = "allow-scripts allow-pointer-lock";
    if (game) frame.className = "game";
    frame.onload = () => {
        cancelFor(id);
        greet(id);
    };
    const reload = () => {
        cancelFor(id);
        frame.src = game ? "./game/index.html" : "./sample.html";
    };
    const update = (action, enabled) =>
        sync({
            player: id,
            input: { action, enabled, id: crypto.randomUUID() },
        }).catch((e) => status(e.message));
    const receive = button("Receiving", () =>
        update("receiving", !states[id].receiving)
    );
    const revoke = button("Revoke", () => update("revoke"));
    const controls = element("div");
    controls.className = "row";
    controls.append(receive, revoke, button("Reconnect", reload));
    card.append(title, items, frame, controls, last);
    frames.set(id, { frame, balance, items, receive, revoke, last });
    reload();
    $("players").append(card);
}

function choice(values) {
    const picker = element("select");
    for (const amount of values) picker.add(new Option(amount + "¢", amount));
    return picker;
}
function review(player, input, peer) {
    const item = products[input.product];
    const send = input.action === "send";
    const cents = input.action === "consume" ? 0 : item?.cents;
    const action = {
        buy: "Buy",
        gift: "Gift",
        collect: "Collect",
        contribute: "Contribute to",
        consume: "Use",
        send: "Send to",
    }[input.action];
    $("title").textContent =
        action +
        " " +
        (send ? names[peer] : item.name + (peer ? " for " + names[peer] : ""));
    $("details").textContent =
        names[player] +
        " · " +
        states[player].balance +
        "¢ available · " +
        (send
            ? "One transfer only"
            : input.action === "consume"
            ? "Uses one item"
            : "Publisher receives " + cents + "¢");
    const options = $("options");
    options.replaceChildren();
    const limits = [10, 25, 50, 100].filter(
        (n) => n > cents && n <= states[player].balance
    );
    const select = choice(send ? [1, 2, 5, 10, 25, 50, 100] : limits);
    const operation = element("select");
    operation.add(new Option("Send", "send"));
    operation.add(new Option("Tip", "tip"));
    const allow = element("input");
    allow.type = "checkbox";
    function render() {
        select.hidden = !send && !allow.checked;
        $("confirm").textContent = send
            ? operation.selectedOptions[0].text + " " + select.value + "¢"
            : !cents
            ? "Use one"
            : (allow.checked
                  ? "Allow " + select.value + "¢ and pay "
                  : "Pay ") +
              cents +
              "¢";
    }
    if (send) {
        select.setAttribute("aria-label", "Transfer amount");
        operation.setAttribute("aria-label", "Transfer type");
        options.append(operation, select);
    } else if (
        input.action === "buy" &&
        limits.length &&
        !states[player].remaining
    ) {
        const label = element("label");
        label.append(allow, "Don’t ask again for this game");
        select.setAttribute("aria-label", "Total limit for 15 minutes");
        options.append(
            label,
            select,
            element(
                "small",
                "A limit includes this order and expires after 15 minutes."
            )
        );
    }
    render();
    operation.onchange = allow.onchange = select.onchange = render;
    dialog.returnValue = "cancel";
    dialog.showModal();
    return new Promise((resolve) => {
        dialog.onclose = () => {
            if (dialog.returnValue !== "confirm") return resolve(false);
            if (send) {
                input.action = operation.value;
                input.cents = Number(select.value);
            }
            if (allow.checked) input.limit = Number(select.value);
            resolve(true);
        };
    });
}

const allowed = {
    buy: ["product", "cents"],
    gift: ["product", "playerId"],
    consume: ["product"],
    collect: ["product"],
    contribute: ["product"],
    inventory: [],
    openProfile: ["playerId"],
};
window.addEventListener("message", async ({ source, origin, data, ports }) => {
    const player = players.find(
        (id) => frames.get(id)?.frame.contentWindow === source
    );
    if (origin !== "null" || !player) return;
    if (data?.type === prefix + "hello") return greet(player);
    if (data?.type === prefix + "ready")
        return source.postMessage({ type: prefix + "entered" }, "*");
    const purchase = data?.type === prefix + "purchase";
    if (
        (!purchase && data?.type !== prefix + "social-request") ||
        ports.length !== 1
    )
        return;
    const [port] = ports;
    const { request, playerId: peer, product } = data;
    const action = purchase ? "buy" : data.action;
    const post = (value) =>
        port.postMessage({
            type: prefix + (purchase ? "purchase-result" : "social-result"),
            request,
            ...value,
        });
    const finish = (reason, items) => {
        post({
            [purchase ? "bought" : "ok"]: !reason,
            ...(reason ? { reason } : items ? { items } : { order: request }),
        });
        port.close();
    };
    if (typeof action !== "string" || !Object.hasOwn(allowed, action))
        return finish("unavailable");
    const keys = [
        "request",
        "type",
        ...(purchase ? [] : ["action"]),
        ...allowed[action],
    ];
    if (
        typeof request !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
            request
        ) ||
        (!purchase && action === "buy") ||
        Object.keys(data).length !== keys.length ||
        !keys.every((k) => Object.hasOwn(data, k)) ||
        (keys.includes("product") &&
            (typeof product !== "string" ||
                !Object.hasOwn(products, product))) ||
        (purchase &&
            (prices[product] !== data.cents ||
                products[product].goalCents ||
                products[product].collectible)) ||
        (action === "gift" && !products[product].giftable) ||
        (action === "consume" &&
            (products[product].goalCents ||
                products[product].collectible ||
                products[product].persistent)) ||
        (action === "collect" && !products[product].collectible) ||
        (action === "contribute" && !products[product].goalCents) ||
        (keys.includes("playerId") &&
            (!players.includes(peer) || player === peer))
    )
        return finish("unavailable");
    if (active) return finish("busy");
    if (action === "inventory") return finish(null, states[player].inventory);
    const frame = frames.get(player).frame;
    if (document.activeElement !== frame || !navigator.userActivation?.isActive)
        return finish("unavailable");
    const input = {
        action: action === "openProfile" ? "send" : action,
        id: request,
        ...(product && { product }),
    };
    const order = {
        player,
        cancel() {
            order.cancelled = true;
            if (dialog.open) dialog.close("cancel");
        },
    };
    active = order;
    port.onmessage = ({ data }) => {
        if (
            data?.request === request &&
            data.cancel === true &&
            !order.submitted
        )
            order.cancel();
    };
    post({ pending: true });
    try {
        const fault = $("fault").value;
        $("fault").value = "";
        if (
            purchase &&
            states[player].remaining >= data.cents &&
            states[player].expiresAt > Date.now()
        ) {
            input.automatic = true;
            post({ pending: true, paying: true });
        } else if (!(await review(player, input, peer)))
            return finish("cancelled");
        if (order.cancelled) return finish("cancelled");
        if (fault === "decline") {
            status("Order declined · No credits moved");
            return finish("failed");
        }
        order.submitted = true;
        await sync({ player, input, peer });
        if (fault === "duplicate") await sync({ player, input, peer });
        if (fault === "drop") {
            status(
                "Settled before disconnect · Check inventory after reconnect"
            );
            frame.src = "about:blank";
            port.close();
            return;
        }
        status(
            names[player] +
                " · " +
                input.action +
                " confirmed" +
                (fault === "duplicate" ? " · Replay settled once" : "")
        );
        finish();
    } catch (error) {
        status("Order failed · " + error.message);
        finish("failed");
    } finally {
        active = undefined;
    }
});
$("advance").onclick = async () => {
    await sync({ advance: true });
    status("Advanced the test clock 15 minutes · Previous limits expired");
};
await sync();
players.forEach(mount);
await sync();
