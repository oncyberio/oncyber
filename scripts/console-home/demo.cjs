// Puts three games and seven galleries in the local emulators, so that Home
// has something to show. Only for a local copy (`pnpm dev:local`): it writes
// to the emulator's project and to .games-releases/, which git ignores.
const fs = require("node:fs");
const path = require("node:path");

process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8085";
const root = path.join(__dirname, "../..");
const pictures = path.join(root, "frontend/public");
const from = (name) =>
    require(require.resolve(name, { paths: [`${root}/frontend`, root] }));
const sharp = from("sharp");
const db = from("firebase-admin")
    .initializeApp({ projectId: "demo-oncyber" })
    .firestore();

const games = [
    ["luna-luna-1987", "Luna Luna", "console-home/luna.webp"],
    ["hotfoot", "Joga3000", "console-home/screens/hotfoot-2048.webp"],
    ["hoop3000", "Hoop3000", "console-home/screens/hoop3000-2048.webp"],
];
const galleries = [
    ["demo-1", "Cafe Terrace", "worlds/cafe-terrace/cover.jpg"],
    ["demo-2", "Jungle Temple", "landing-build/jungle-temple.jpg"],
    ["demo-3", "Jungle Ruins", "landing-build/jungle-ruins.jpg"],
    ["demo-4", "Night City", "images/cyberpunk.webp"],
    ["demo-5", "The Long Room", "images/room.png"],
    ["demo-6", "Hero Hall", "images/hero2.jpg"],
    [
        "demo-7",
        "A gallery with a rather long name that has to wrap somewhere",
        "images/hero.jpg",
    ],
];

(async () => {
    const now = new Date().toISOString();
    for (const [index, [id, title, art]] of games.entries()) {
        const release = String(index + 1).padStart(16, "a");
        const folder = path.join(root, ".games-releases", id, release);
        fs.mkdirSync(folder, { recursive: true });
        await sharp(path.join(pictures, art))
            .resize(1280, 720, { fit: "cover" })
            .jpeg({ quality: 82 })
            .toFile(path.join(folder, "thumbnail.jpg"));
        fs.writeFileSync(
            path.join(folder, "index.html"),
            "<!doctype html><title>demo</title>"
        );
        await db
            .collection("publishedGames")
            .doc(id)
            .set({
                id,
                owner: "demo-user-1",
                status: "listed",
                slug: id.replace(/-1987/, ""),
                entry: {
                    title,
                    tagline: "A game for the local copy",
                    description: "Stands in for the published one.",
                    players: { min: 1, max: 8 },
                    partySizes: [2, 3, 4, 5, 6, 7, 8],
                    devices: ["keyboard", "gamepad", "touch"],
                    tags: [],
                    crowdLabel: "",
                },
                current: release,
                releases: [
                    {
                        release,
                        backend: "local",
                        publishedAt: now,
                        files: 1,
                        bytes: 10,
                        check: "self-reported",
                        renderer: "webgpu",
                        gameplay: "passed",
                        uiSeparation: "passed",
                        gamepad: "passed",
                        thumbnail: true,
                    },
                ],
                createdAt: now,
                updatedAt: now,
            });
    }
    for (const [index, [id, headline, art]] of galleries.entries()) {
        const cover = `/${art}`;
        await db
            .collection("exhibits")
            .doc(id)
            .set(
                {
                    info: {
                        room: "white-cube",
                        headline,
                        curator: "Demo Curator",
                        customLink: id,
                        description: "A sample gallery for the local copy.",
                        cHeroImg: cover,
                        fHeroImg: cover,
                        heroImg: cover,
                    },
                    artworks: {},
                    portals: {},
                    kitbash: {},
                    owner: "demo-user-1",
                    isPublic: true,
                    published: true,
                    deleted: false,
                    number_of_visits: 900 - 40 * index,
                    lastUpdatedAt: Date.now() - index * 1000,
                    createdAt: Date.now(),
                    tags: [],
                    chains: [],
                    collections: [],
                },
                { merge: true }
            );
    }
    console.log(`${games.length} games and ${galleries.length} galleries`);
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
