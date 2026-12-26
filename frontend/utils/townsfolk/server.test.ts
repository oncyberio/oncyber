jest.mock("@utils/firebaseAdmin", () => ({ db: {} }));
import {
    PERSONAS,
    personaFor,
    speakingSeconds,
    writtenLine,
} from "@features/cafeTerrace/townsfolk";
import { askTownsperson, cleanLine, townsfolkMessages } from "./server";

test("the model reads who they are, then the last turns as a conversation", () => {
    const messages = townsfolkMessages(PERSONAS.waiter, [
        { from: "visitor", text: "Bonsoir" },
        { from: "townsperson", text: "Bonsoir!" },
        { from: "visitor", text: "  " },
    ]);
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toContain("Joseph");
    expect(messages[0].content).toContain("1888");
    expect(messages.slice(1).map((m) => m.role)).toEqual(["user", "assistant"]);
});

test("a spoken line loses its quotes and stage directions", () => {
    expect(cleanLine('"Bonsoir! *wipes a glass* Coffee?"')).toBe(
        "Bonsoir! Coffee?"
    );
});

test("a failed answer is empty, so the page uses a written line", async () => {
    const fetcher: any = async () => ({
        ok: false,
        json: async () => ({ error: { message: "nope" } }),
    });
    const { text } = await askTownsperson(
        PERSONAS.painter,
        [{ from: "visitor", text: "hi" }],
        fetcher,
        { OPENROUTER_API_KEY: "k" }
    );
    expect(text).toBe("");
    expect(writtenLine(PERSONAS.painter, 5)).toBe(PERSONAS.painter.lines[1]);
});

test("everyone in the cast has a voice, and lines take time to say", () => {
    expect(personaFor("nobody").name).toBe("A local");
    expect(speakingSeconds("one two three four five six")).toBeCloseTo(2.4);
    expect(speakingSeconds("")).toBe(1.2);
});

import { parkLine, parkWorker } from "@features/games/townsfolk/parkCast";

test("the gate and five other attendants have a Hamburg setting and separate voices", async () => {
    const staff = ["gate", "orchard", "mirror", "chairs", "music", "boats"].map(
        (id) => parkWorker("luna-" + id)
    );
    expect(new Set(staff.map((p) => p.name)).size).toBe(6);
    expect(parkWorker("constructor")).toBeUndefined();
    const turns = [
        { from: "visitor" as const, text: "Where is the big wheel?" },
    ];
    const mock = jest.fn(async (_url: string, options: RequestInit) => {
        const { messages } = JSON.parse(String(options.body));
        expect(messages[0].content).toContain("Hamburg");
        expect(messages[0].content).toContain("1987");
        expect(messages[0].content).toContain("Lotte");
        expect(messages[0].content).not.toContain("Arles");
        expect(messages[1].content).toBe(turns[0].text);
        return {
            ok: true,
            json: async () => ({
                choices: [{ message: { content: "By the yellow walls!" } }],
            }),
        };
    });
    const answer = await askTownsperson(staff[0], turns, mock as any, {
        OPENROUTER_API_KEY: "test",
    });
    expect(answer.text).toBe("By the yellow walls!");
    expect(parkLine(staff[1], turns)).toContain("gondola");
    expect(
        parkLine(staff[5], [{ from: "visitor", text: "How do I paddle?" }])
    ).toContain("current");
});

import { dailyLimit } from "./server";
test("blank deployment placeholders use the daily allowance, explicit zero stays off", () => {
    expect(dailyLimit({ TOWNSFOLK_DAILY_LIMIT: "  " })).toBe(60);
    expect(dailyLimit({ TOWNSFOLK_DAILY_LIMIT: "0" })).toBe(0);
    expect(dailyLimit({ TOWNSFOLK_DAILY_LIMIT: "12" })).toBe(12);
});

test("a park worker's reply carries its gesture, without the tag", async () => {
    const worker = parkWorker("luna-boats")!;
    const mock = jest.fn(async (_url: string, options: RequestInit) => {
        const { messages } = JSON.parse(String(options.body));
        expect(messages[0].content).toContain("[shrug]");
        return {
            ok: true,
            json: async () => ({
                choices: [
                    {
                        message: {
                            content:
                                "[point] Past the concert shell, on the left.",
                        },
                    },
                ],
            }),
        };
    });
    const answer = await askTownsperson(
        worker,
        [{ from: "visitor", text: "Where are the boats?" }],
        mock as any,
        { OPENROUTER_API_KEY: "test" }
    );
    expect(answer.text).toBe("Past the concert shell, on the left.");
    expect(answer.gesture).toBe("point");
});

test("the guide's answer reaches the model as a fact to use in its own words", () => {
    const worker = parkWorker("luna-gate")!;
    const brief = (text: string) =>
        townsfolkMessages(worker, [{ from: "visitor", text }])[0].content;
    const wheel = brief("Where is the wheel?");
    expect(wheel).toContain("Walk to the white wheel at the far end");
    expect(wheel).toContain("in your own words");
    expect(brief("Is it going to rain tonight?")).not.toContain(
        "park guide's answer"
    );
    // Only park workers have a guide.
    expect(
        townsfolkMessages(PERSONAS.waiter, [
            { from: "visitor", text: "Where is the wheel?" },
        ])[0].content
    ).not.toContain("park guide's answer");
});

test("a park worker's model continues an opening bracket into a gesture tag", async () => {
    const ask = async (persona: any, content: string) => {
        let sent: { role: string; content: string }[] = [];
        const mock = async (_url: string, options: RequestInit) => {
            sent = JSON.parse(String(options.body)).messages;
            return {
                ok: true,
                json: async () => ({ choices: [{ message: { content } }] }),
            };
        };
        const answer = await askTownsperson(
            persona,
            [{ from: "visitor", text: "Will it rain?" }],
            mock as any,
            { OPENROUTER_API_KEY: "test" }
        );
        return { ...answer, last: sent.at(-1) };
    };
    const gate = parkWorker("luna-gate")!;
    expect(await ask(gate, "shrug] Who can say?")).toMatchObject({
        text: "Who can say?",
        gesture: "shrug",
        last: { role: "assistant", content: "[" },
    });
    // A whole tag, or none at all, reads the same as before.
    expect(await ask(gate, "[nod] It might.")).toMatchObject({
        text: "It might.",
        gesture: "nod",
    });
    const plain = await ask(gate, "It might.");
    expect(plain.text).toBe("It might.");
    expect(plain.gesture).toBeUndefined();
    // Nobody else is given a bracket to finish.
    expect((await ask(PERSONAS.waiter, "Peut-être.")).last).toEqual({
        role: "user",
        content: "Will it rain?",
    });
});
