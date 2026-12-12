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
