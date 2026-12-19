import {
    modVoiceChange,
    modVoiceOn,
    onModVoice,
    readModVoice,
    setModVoice,
} from "./modVoice";

afterEach(() => setModVoice(false));

test("the switch tells listeners only when it moves", () => {
    const seen: boolean[] = [];
    const off = onModVoice((on) => seen.push(on));
    expect(setModVoice(true)).toBe(true);
    expect(setModVoice(true)).toBe(false);
    expect(modVoiceOn()).toBe(true);
    expect(setModVoice(false)).toBe(true);
    off();
    setModVoice(true);
    expect(seen).toEqual([true, false]);
});

test("switching on takes back every microphone but a moderator's", () => {
    const base = { on: true, needsHostPermission: false };
    expect(modVoiceChange({ ...base, isMod: false, voice: "enabled" })).toBe(
        "disable"
    );
    expect(modVoiceChange({ ...base, isMod: true, voice: "enabled" })).toBe(
        null
    );
    // A waiting request stays for the moderator to answer.
    expect(modVoiceChange({ ...base, isMod: false, voice: "pending" })).toBe(
        null
    );
});

test("switching off gives voices back only where anyone may talk", () => {
    const base = { on: false, isMod: false, voice: "disabled" as const };
    expect(modVoiceChange({ ...base, needsHostPermission: false })).toBe(
        "enable"
    );
    expect(modVoiceChange({ ...base, needsHostPermission: true })).toBe(null);
    expect(
        modVoiceChange({
            ...base,
            needsHostPermission: false,
            voice: "enabled",
        })
    ).toBe(null);
});

test("only a boolean `on` is read", () => {
    expect(readModVoice({ on: true })).toBe(true);
    expect(readModVoice({ on: false })).toBe(false);
    expect(readModVoice({ on: "yes" })).toBe(null);
    expect(readModVoice(null)).toBe(null);
});
