import {
    activityKey,
    historySize,
    recent,
    validReceipt,
    saveReceipt,
} from "./walletActivity";
import stand from "./lemonade.json";

const receipt = (n: number) => ({
    hash: "0x" + n.toString(16).padStart(64, "0"),
    time: 1700000000000 + n,
    cents: 2,
    product: "lemonade",
});

test("the same wallet does not expose receipts across accounts or shops", () => {
    const key = (
        who: string,
        address: string,
        recipient = stand.commerce.recipient
    ) => activityKey(who, address, { ...stand.commerce, recipient });
    expect(key("one", "0xAA")).toBe(key("one", "0xaa"));
    expect(
        new Set([
            key("one", "0xaa"),
            key("two", "0xaa"),
            key("one", "0xbb"),
            key("one", "0xaa", "other"),
        ]).size
    ).toBe(4);
});
test("a late photograph updates its row without duplicating, reordering or growing the book", () => {
    const entries = Array.from({ length: historySize + 10 }, (_, i) =>
        receipt(i)
    );
    const entry = { ...entries.at(-2), image: "data:image/jpeg;base64,YWJj" };
    const list = recent(entries, entry);
    expect(list).toHaveLength(historySize);
    expect(new Set(list.map((row) => row.hash)).size).toEqual(historySize);
    expect(list[0]).toEqual(entries.at(-1));
    expect(list[1]).toEqual(entry);
    expect(list.at(-1)).toEqual(entries[10]);
});
test("ignore corrupt rows, remote images and unsupported image formats", () => {
    const good = receipt(1);
    expect(validReceipt({ ...good, product: undefined, cents: 0 })).toBe(true);
    for (const invalid of [
        { image: "https://example.org/a.jpg" },
        { image: "data:image/svg+xml;base64,YQ==" },
        { image: "data:image/jpeg;base64," + "a".repeat(50000) },
        { hash: "abc" },
        { time: NaN },
        { cents: -2 },
    ]) {
        expect(validReceipt({ ...good, ...invalid })).toBe(false);
    }
});
test("no image is requested for a limit change and unavailable storage cannot reject a payment", async () => {
    const capture = jest.fn(async () => {
        throw new Error("frame unavailable");
    });
    await expect(
        saveReceipt("account", { ...receipt(1), product: undefined }, capture)
    ).resolves.toBeUndefined();
    expect(capture).not.toHaveBeenCalled();
    await expect(
        saveReceipt("account", receipt(2), capture)
    ).resolves.toBeUndefined();
    expect(capture).toHaveBeenCalledTimes(1);
});
