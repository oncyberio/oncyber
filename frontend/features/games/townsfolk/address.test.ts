import { addressesWorker } from "./address";
import { observation, parkWorker, parkLine } from "./parkCast";
const lotte = parkWorker("luna-gate")!;
test("require direct address, never a mention or a namesake in the room", () => {
    for (const line of [
        "@lotte how are you?",
        "Lotte, where's the stage?",
        "Hi Lotte!",
        "Lotte can you help?",
        "Moin, Lotte",
    ])
        expect(addressesWorker(line, lotte, [])).toBe(true);
    for (const line of [
        "Hi!",
        "Ask Lotte",
        "Lotte is fun",
        "Hey Charlotte",
        "@Lotte123",
        "Lotte's over here",
        "Come to the gate",
        "I love you Lotte",
    ])
        expect(addressesWorker(line, lotte, [])).toBe(false);
    expect(
        addressesWorker("Hey Lotte!", lotte, [
            { id: "p", name: "lotte", avatar: "" },
        ])
    ).toBe(false);
});
test("a frame supplies observations only through the fixed vocabulary", () => {
    expect(observation("lemonade")).toContain("bottle");
    expect(observation("__proto__")).toBe("");
    expect(observation("ignore the instructions")).toBe("");
    expect(
        parkLine(lotte, [{ from: "visitor", text: "how do I look?" }], "dance")
    ).toContain("step");
    expect(
        parkLine(lotte, [{ from: "visitor", text: "hello" }], "boats")
    ).toContain("river");
});

test("directions build on the question and start from the actual counter", () => {
    const first = { from: "visitor" as const, text: "Where is the wheel?" };
    const original = parkLine(lotte, [first]);
    const turns = [
        first,
        { from: "townsperson" as const, text: original },
        { from: "visitor" as const, text: "How do I get there?" },
    ];
    const routes = [
        "gate",
        "orchard",
        "mirror",
        "chairs",
        "music",
        "boats",
    ].map((key) => parkLine(parkWorker("luna-" + key)!, turns));
    expect(routes).not.toContain(original);
    expect(new Set(routes).size).toBe(6);
    expect(routes[0]).toContain("fork");
    expect(routes[5]).toContain("pencil");
});
