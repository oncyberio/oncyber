// A real party between two visitors against the lobby server of the running app.
//   node party.mjs <WxH@d of A> <WxH@d of B> [link|name]
import { BASE, open, shot, size } from "./browser.mjs";
const A = size(process.argv[2] || "1440x900@1"),
    B = size(process.argv[3] || "390x844@1"),
    how = process.argv[4] || "link";
const t0 = Date.now(),
    step = (...a) =>
        console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5), ...a);
const {
    browser,
    page: a,
    visitor,
} = await open({
    at: A,
    context: { permissions: ["clipboard-read", "clipboard-write"] },
});
const say = async (p, name) =>
    step(
        name,
        JSON.stringify(
            await p.evaluate(() => {
                const text = (s) =>
                    [...document.querySelectorAll(s)]
                        .map((e) =>
                            (e.getAttribute("aria-label") || e.innerText)
                                .replace(/\s*\n\s*/g, " | ")
                                .trim()
                        )
                        .filter(Boolean);
                return {
                    seats: text("[data-play-seats],[data-play-seats-full]")[0],
                    faces: document.querySelectorAll(
                        ".hero .seat:not([data-free])"
                    ).length,
                    main: document
                        .querySelector("[data-launch]")
                        ?.innerText.replace(/\n/g, " "),
                    note: document.querySelector(".party-note")?.innerText,
                    party: document
                        .querySelector("[data-console-party]")
                        ?.innerText.replace(/\n/g, " "),
                    people: text("[data-stage-spot]"),
                    dialog: text("[data-console-dialog]")[0]?.slice(0, 300),
                    cards: text("article").slice(0, 3),
                    at: location.pathname + location.search,
                };
            })
        )
    );
const until = async (p, name, fn, arg, ms = 20000) => {
    try {
        await p.waitForFunction(fn, arg, { timeout: ms, polling: 200 });
        step("ok:", name);
        return true;
    } catch {
        step("NOT:", name);
        return false;
    }
};
const button = (p, name) => p.getByRole("button", { name });
await a.waitForSelector("[data-play-seats]", { timeout: 60000 });
await a.locator("[data-play-seats]").click();
await button(a, "Invite with a link").first().waitFor({ timeout: 25000 });
step("A opened Party from the seats");
let b;
if (how === "link") {
    await a.waitForTimeout(1500);
    await button(a, "Invite with a link").first().click();
    await a.waitForTimeout(1800);
    const link = await a.evaluate(() =>
        navigator.clipboard.readText().catch(() => "")
    );
    step("link copied:", link.replace(/=.*/, "=…"));
    b = await visitor(B);
    await b.goto(link.replace(/^https?:\/\/[^/]+/, BASE), {
        waitUntil: "domcontentloaded",
    });
} else {
    b = await visitor(B);
    await b.locator("[data-console-party]").click();
    await button(b, "Invite with a link").first().waitFor({ timeout: 25000 });
    await until(
        a,
        "A sees B in the lobby",
        () =>
            !!document.querySelector(
                '[data-console-dialog] button[aria-label^="Invite "]'
            )
    );
    await shot(a, "p-1-list");
    await b.keyboard.press("Escape");
    await a
        .locator('[data-console-dialog] button[aria-label^="Invite "]')
        .first()
        .click();
    await until(
        b,
        "B has the invitation",
        () => !!document.querySelector("article")
    );
    await b.waitForTimeout(500);
    await shot(b, "p-2-invitation");
    await say(b, "B");
    await b.locator("article button").first().click();
}
const together = () =>
    document.querySelectorAll(".hero .seat:not([data-free])").length === 2;
const okA = await until(a, "A's seats show both", together, null, 30000),
    okB = await until(b, "B's seats show both", together, null, 30000);
await say(a, "A");
await say(b, "B");
for (const p of [a, b]) {
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
}
const live = () =>
    document.querySelectorAll('[data-console-figure="live"]').length;
await a.waitForTimeout(5000);
step("figures", await a.evaluate(live), await b.evaluate(live));
await shot(a, "p-3-a");
await shot(b, "p-3-b");
await say(a, "A closed Party");
await say(b, "B closed Party");
if (process.env.STOP) {
    await browser.close();
    process.exit();
}
// Ready
await b.locator(".party-note").click();
await until(a, "A hears that B is ready", () =>
    /2 of 2|Everyone|ready/i.test(
        document.querySelector(".party-note")?.innerText ?? ""
    )
);
await say(a, "A");
await say(b, "B");
await shot(a, "p-4-a");
await shot(b, "p-4-b");
await a.locator("[data-launch]").click();
step("A pressed", "Play together");
await until(
    a,
    "A is on the game's page",
    () => location.pathname.startsWith("/games/"),
    null,
    40000
);
await until(
    b,
    "B followed",
    () => location.pathname.startsWith("/games/"),
    null,
    40000
);
step(
    "A at",
    a.url().replace(/^https?:\/\/[^/]+/, ""),
    " B at",
    b.url().replace(/^https?:\/\/[^/]+/, "")
);
await a.waitForTimeout(3000);
await shot(a, "p-5-a");
await shot(b, "p-5-b");
await browser.close();
