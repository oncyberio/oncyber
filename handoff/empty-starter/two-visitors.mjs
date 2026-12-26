// Two people at one game's page: a guest and the sample account. The guest
// walks ahead. Saves what each of them sees, and says whether both see two.
//
//   pnpm dev:local     # in another terminal
//   node handoff/empty-starter/two-visitors.mjs http://localhost:13000/games/empty-space /tmp/two
import { launch, signIn, together, visitor } from "./browser.mjs";

const [url, out] = process.argv.slice(2);
if (!out)
    throw new Error("two-visitors.mjs <url> <where to save the pictures>");

const browser = await launch();
const scale = Number(process.env.SCALE ?? 1);
const guest = await visitor(browser, { name: "guest", scale });
const member = await visitor(browser, { name: "member", scale });
await signIn(member);
const both = [guest, member];
const open = { waitUntil: "domcontentloaded", timeout: 180000 };
await Promise.all(both.map((page) => page.goto(url, open)));
const seen = await Promise.all(both.map((page) => together(page, 2)));

// The development server's own badge isn't part of the page.
const badge = "nextjs-portal { display: none }";
await Promise.all(both.map((page) => page.addStyleTag({ content: badge })));
const picture = async (moment) => {
    await guest.screenshot({ path: `${out}-${moment}-guest.png` });
    await member.screenshot({ path: `${out}-${moment}-member.png` });
};
await guest.waitForTimeout(8000);
await picture("arrive");
await guest.mouse.click(640, 300);
await guest.keyboard.down("KeyW");
await guest.waitForTimeout(3500);
await picture("walking");
await guest.keyboard.up("KeyW");
await guest.waitForTimeout(1500);
await picture("ahead");
await browser.close();
console.log("both see two people:", seen.every(Boolean));
process.exitCode = seen.every(Boolean) ? 0 : 1;
