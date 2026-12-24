// One-time migration of a prepared park, before its first versioned push.
// Keep both inputs intact. No package install, login or published game change.
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { readProject } from "../../../../games/cli/lib/project.mjs";
import {
    collectSource,
    packSource,
    unpackSource,
    writeSource,
    hash,
} from "../../../../games/cli/lib/gameSource.mjs";

const [prepared, base, output] = process.argv.slice(2);
if (!prepared || !base || !output)
    throw Error(
        "Expected prepared Luna copy, original Luna folder and new output folder."
    );
const project = readProject(resolve(prepared, "oncyber"));
if (project.id !== "luna-luna-1987")
    throw Error("Choose the prepared Luna Luna project.");
const source = collectSource(project, "..");
const files = source.files;
const manifest = JSON.parse(files.get("oncyber/game.json"));
const main = files.get("oncyber/src/game.js").toString();
const old = `    const bottles = window.parent !== window &&
        location.origin === 'https://oncyber-git-dev-commerce-oncyber.vercel.app'
        ? bottleCounter(connectCommerce(stand.commerce), signal)
        : undefined;`;
const access = "            bottles,";
if (
    !main.includes(old) ||
    !main.includes("const moments = connectMoments();") ||
    main.split(access).length !== 2
)
    throw Error(
        "Review the park's checkout and postcard integration before migrating."
    );
const shared = main
    .replace(
        old,
        `    const shop = connectCommerce(stand.commerce);
    const bottles = bottleCounter(shop, signal);
    listenForReceipt(shop, signal);`
    )
    .replace(
        access,
        `            get bottles() {
                return shop.available || bottles.pending ? bottles : undefined;
            },`
    );
// Reuse the existing canvas-only receipt helper while the parent offers
// checkout. Dispose its listener along with the park on every exit.
const receipt = readFileSync(
    new URL(
        "../../../../frontend/scripts/luna-postcard/receipt.js",
        import.meta.url
    ),
    "utf8"
);
if (receipt.split("window.addEventListener(").length !== 2)
    throw Error("Review the receipt listener before migration.");
files.set(
    "oncyber/moment-runtime/receipt.js",
    Buffer.from(`export function listenForReceipt(shop, signal) {
    const listen = (type, handler) => window.addEventListener(type, (event) => {
        if (shop.available) handler(event);
    }, {signal});
    ${receipt.replace("window.addEventListener(", "listen(")}
}
`)
);
files.set(
    "oncyber/src/game.js",
    Buffer.from(
        `import { listenForReceipt } from '../moment-runtime/receipt.js';\n` +
            shared
    )
);
manifest.hostFeatures = ["commerce", "moments"];
files.set(
    "oncyber/game.json",
    Buffer.from(JSON.stringify(manifest, null, 4) + "\n")
);
files.set(
    "oncyber/moment-runtime/commerce.ts",
    readFileSync(
        new URL("../../../../games/runtime/src/commerce.ts", import.meta.url)
    )
);
// The older overlay could borrow node_modules. A fresh pull also needs
// the exact SDK archive referenced in the prepared park's package.json.
const archive = "sdk/oncyber-0.2.3-chat.1.tgz";
const pkg = JSON.parse(files.get("oncyber/package.json"));
const bytes = readFileSync(join(base, "oncyber", archive));
if (
    pkg.devDependencies.oncyber !== "file:" + archive ||
    hash(bytes) !==
        "6e6f6119c7958671b751c161b457ecf3244459ea03a9d4c3ef6cc00e170c6af4"
)
    throw Error("Check the pinned SDK version before migration.");
files.set("oncyber/" + archive, bytes);
const chunks = packSource(source);
const restored = unpackSource(chunks, project.id);
const dir = writeSource(resolve(output), restored);
const copy = collectSource(readProject(dir), "..");
if (packSource(copy).map(hash).join() !== chunks.map(hash).join())
    throw Error("Restored source differs.");
console.log(
    "Shared park ready for review in",
    dir,
    "with",
    copy.files.size,
    "files and",
    chunks.length,
    "verified chunks."
);
