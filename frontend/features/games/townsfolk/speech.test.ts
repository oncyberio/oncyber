/** @jest-environment jsdom */
import { listenOnce, readLine, WORD_MS } from "./speech";

test("one utterance, including partial words, ends at a final result or walking away", () => {
    let mic;
    class Fake {
        start() {
            mic = this;
        }
        abort() {}
    }
    const result = (isFinal: boolean) => ({
        results: [{ 0: { transcript: "  My ticket! " }, isFinal }],
    });
    const heard = jest.fn(),
        fail = jest.fn();
    const stop = listenOnce(Fake as any, heard, fail);
    mic.onresult(result(false));
    mic.onresult(result(true));
    mic.onresult(result(true));
    mic.onend();
    expect(heard.mock.calls).toEqual([
        ["My ticket!", false],
        ["My ticket!", true],
    ]);
    expect(fail).not.toHaveBeenCalled();
    stop();
    const leave = listenOnce(Fake as any, heard, fail);
    leave();
    mic.onresult(result(true));
    expect(heard).toHaveBeenCalledTimes(2);
    listenOnce(Fake as any, heard, fail);
    mic.onerror({ error: "not-allowed" });
    expect(fail).toHaveBeenCalledWith(expect.stringContaining("Type"));
});

describe("a staff line is read, never spoken", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test("a beat for each word after the first, then done once", () => {
        const speak = jest.fn();
        (window as any).speechSynthesis = { speak, cancel: jest.fn() };
        const beat = jest.fn(),
            done = jest.fn();
        // Ten words: nine beats after the caller's own first one.
        readLine(
            "one two three four five six seven eight nine ten",
            beat,
            done
        );
        jest.advanceTimersByTime(WORD_MS * 3);
        expect(beat).toHaveBeenCalledTimes(3);
        jest.advanceTimersByTime(WORD_MS * 20);
        expect(beat).toHaveBeenCalledTimes(9);
        expect(done).toHaveBeenCalledTimes(1);
        // No voice was asked for, whatever the browser offers.
        expect(speak).not.toHaveBeenCalled();
        delete (window as any).speechSynthesis;
    });

    test("a short line still stands three seconds, and a long one ends", () => {
        const done = jest.fn();
        readLine("Moin!", jest.fn(), done);
        jest.advanceTimersByTime(2999);
        expect(done).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1);
        expect(done).toHaveBeenCalledTimes(1);
        const beat = jest.fn(),
            over = jest.fn();
        readLine(Array(200).fill("word").join(" "), beat, over);
        jest.advanceTimersByTime(25000);
        expect(over).toHaveBeenCalledTimes(1);
        const beats = beat.mock.calls.length;
        jest.advanceTimersByTime(60000);
        expect(beat).toHaveBeenCalledTimes(beats);
    });

    test("walking away calls the read off: no beat and no end after", () => {
        const beat = jest.fn(),
            done = jest.fn();
        const stop = readLine("one two three four five six", beat, done);
        jest.advanceTimersByTime(WORD_MS);
        stop();
        jest.advanceTimersByTime(60000);
        expect(beat).toHaveBeenCalledTimes(1);
        expect(done).not.toHaveBeenCalled();
    });

    test("nothing in the staff's code asks the browser for a voice", () => {
        const fs = require("fs") as typeof import("fs");
        const path = require("path") as typeof import("path");
        const spoken = fs
            .readdirSync(__dirname)
            .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
            .filter((file) =>
                /speechSynthesis|SpeechSynthesisUtterance/.test(
                    fs.readFileSync(path.join(__dirname, file), "utf8")
                )
            );
        expect(spoken).toEqual([]);
    });
});
