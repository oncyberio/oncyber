// A round of a game made with the rounds example, between two people: one
// starts head to head, the other joins. Saves both screens at each step.
//
//   node handoff/empty-starter/party-round.mjs "http://localhost:13000/games/<id>?party=2" /tmp/round
import { launch, signIn, together, visitor } from "./browser.mjs";

const [url, out] = process.argv.slice(2);
if (!out) throw new Error("party-round.mjs <url> <where to save the pictures>");
const id = new URL(url).pathname.split("/").pop();

const browser = await launch();
const guest = await visitor(browser, { name: "guest", w: 1100, h: 700 });
const member = await visitor(browser, { name: "member", w: 1100, h: 700 });
await signIn(member);
const both = [guest, member];
const open = { waitUntil: "domcontentloaded", timeout: 180000 };
await Promise.all(both.map((page) => page.goto(url, open)));
const seen = await Promise.all(both.map((page) => together(page, 2)));
console.log("both see two people:", seen.every(Boolean));

const game = (page) =>
    page.frames().find((frame) => frame.url().includes(`/releases/${id}`));
const press = async (page, name) => {
    const button = game(page)
        .locator("button")
        .filter({ hasText: name })
        .first();
    if (!(await button.count()) || !(await button.isVisible())) return false;
    await button.click({ timeout: 5000 });
    return true;
};
let step = 0;
const picture = async (moment) => {
    step++;
    await guest.screenshot({ path: `${out}-${step}-guest.png` });
    await member.screenshot({ path: `${out}-${step}-member.png` });
    console.log(step, moment);
};

await guest.waitForTimeout(6000);
await picture("arrived");
await press(guest, /play/i);
await guest.waitForTimeout(1500);
await picture("the menu");
console.log("one starts:", await press(guest, /head to head/i));
await guest.waitForTimeout(3500);
await picture("one started");
console.log("the other joins:", await press(member, /join/i));
await guest.waitForTimeout(3000);
await picture("both in");
await guest.mouse.click(550, 200);
for (const [key, ms] of [
    ["KeyW", 1500],
    ["KeyA", 1200],
    ["KeyS", 2500],
    ["KeyD", 2400],
    ["KeyW", 2500],
]) {
    await guest.keyboard.down(key);
    await guest.waitForTimeout(ms);
    await guest.keyboard.up(key);
}
await picture("walked");
for (let i = 0; i < 4; i++) {
    await guest.waitForTimeout(12000);
    await picture("later");
}
await browser.close();
