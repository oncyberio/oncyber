/** @jest-environment node */
import { bookOf, changeGame, snapshot, stagedGame } from "./gameVersions";
import { memoryDocs } from "./memoryFirestore.jest";
import {
    planPublish,
    publishedProducts,
    publisherAt,
    PublishRefused,
    registeredGameFrame,
    type PublishedGame,
} from "./publishedGames";
import {
    loadRegisteredGame,
    forgetPublishedGames,
} from "./publishedGamesServer";

jest.mock("@utils/firebaseAdmin", () =>
    require("./memoryFirestore.jest").memoryFirebaseAdmin()
);
jest.mock("../gamesPreview", () => ({ gamesPreviewEnabled: () => true }));

const now = new Date("2026-01-01");
const id = "test-stand";
const drink = {
    name: "Lemonade",
    cents: 2,
    giftable: true,
    image: "images/drink.webp",
};
const files = [{ path: drink.image, bytes: 128 }];
const shop = { drink };
const special = { drink: { ...drink, cents: 1, image: "images/sale.webp" } };

function publish(
    products?: PublishedGame["products"],
    record: PublishedGame | null = null
) {
    return planPublish({
        id,
        record,
        products,
        now,
        owner: "author",
        publisher: publisherAt(null, now),
        entry: {
            title: "Test stand",
            tagline: "",
            description: "",
            players: { min: 1, max: 2 },
            partySizes: [2],
            devices: ["desktop"],
            tags: [],
            crowdLabel: "",
        },
        release: {
            release: "a".repeat(16),
            files: 3,
            bytes: 100,
            backend: "local",
            check: "self-reported",
            renderer: "webgpu",
            gameplay: "passed",
            uiSeparation: "passed",
            gamepad: "unclaimed",
            publishedAt: now.toISOString(),
        },
    }).record;
}

test("publish keeps the catalog, never a game-supplied payment route", () => {
    const recipient = "0x" + "a".repeat(40);
    const products = publishedProducts(
        {
            recipient,
            products: {
                drink: {
                    ...drink,
                    name: " Lemonade ",
                    recipient,
                    allowance: 99,
                },
            },
        },
        files
    );
    expect(products).toEqual(shop);
    const record = publish(products);
    expect(registeredGameFrame(record).products).toEqual(shop);
    const removed = publish(publishedProducts(undefined, files), record);
    expect(registeredGameFrame(removed).products).toBeUndefined();
    expect(
        registeredGameFrame({ ...record, releases: [] }).products
    ).toBeUndefined();
    expect(
        registeredGameFrame({ ...record, status: "unpublished" }).products
    ).toBeUndefined();
});

test("old releases keep their products, but a new release must include each image", () => {
    const old = { drink: { name: "Lemonade", cents: 2 } };
    expect(registeredGameFrame(publish(old)).products).toEqual(old);
    expect(() => publishedProducts({ products: old }, files)).toThrow(
        /drink\.image/
    );
    for (const build of [[], [{ path: drink.image, bytes: 0 }]]) {
        expect(() => publishedProducts({ products: shop }, build)).toThrow(
            /drink\.image.*images\/drink\.webp/
        );
    }
});

test.each([
    { image: "https://example.org/drink.png" },
    { image: "../drink.png" },
    { image: "images/missing.webp" },
    { cents: 0 },
    { cents: 101 },
    { giftable: "false" },
    { goalCents: 10 },
    { giftable: false, goalCents: 11 },
    { name: "Drink\u202e" },
])("rejects malformed product %j before publishing", (patch) => {
    expect(() =>
        publishedProducts(
            { products: { drink: { ...drink, ...patch } } },
            files
        )
    ).toThrow(PublishRefused);
});

test("the live revision controls prices and images even when the release files are identical", async () => {
    const original = publish(shop);
    const staged = stagedGame(
        original,
        publish(special, original),
        {
            branch: "main",
            parent: 1,
            expected: 1,
            baseRelease: original.current,
            parts: ["f".repeat(64)],
            message: "Sale",
        },
        now,
        ["commerce"]
    ).record;
    expect(registeredGameFrame(staged).products).toEqual(shop);
    const change = (
        game: PublishedGame,
        action: "promote" | "rollback",
        revision: number
    ) =>
        changeGame(
            game,
            { id, action, revision, generation: bookOf(game).generation },
            snapshot(game),
            now
        );
    const promoted = change(staged, "promote", 2);
    expect(registeredGameFrame(promoted)).toMatchObject({
        products: special,
        hostFeatures: ["commerce"],
    });
    expect(
        registeredGameFrame(change(promoted, "rollback", 1)).products
    ).toEqual(shop);

    // Visiting a retained revision always isolates it, even if it is the live build.
    try {
        memoryDocs.set("gameVersionData/" + id + ".2", snapshot(promoted));
        for (const record of [staged, promoted]) {
            memoryDocs.set("publishedGames/" + id, record);
            forgetPublishedGames();
            const preview = await loadRegisteredGame(id, "2");
            expect(preview?.frame.preview).toBe(2);
            expect(preview.frame).not.toHaveProperty("products");
            expect(preview.frame).not.toHaveProperty("hostFeatures");
        }
    } finally {
        memoryDocs.clear();
        forgetPublishedGames();
    }
});
