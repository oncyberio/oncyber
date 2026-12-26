import { dockMessage, readDock, readDockSound } from "./worldDock";

test("a frame can request only the host's sound hint or muted state", () => {
    expect(readDockSound({ sound: { kind: "hint", label: "custom" } })).toEqual(
        { kind: "hint" }
    );
    expect(readDockSound({ sound: { kind: "state", muted: false } })).toEqual({
        kind: "state",
        muted: false,
    });
    expect(
        readDockSound({ sound: { kind: "state", muted: "yes" } })
    ).toBeNull();
    expect(readDockSound({ sound: { kind: "other" } })).toBeNull();
    expect(readDockSound({})).toBeNull();
});

test("the world's buttons cross as how they look, never what they do", () => {
    const onClick = jest.fn();
    const sent = JSON.parse(
        JSON.stringify(
            dockMessage([
                {
                    id: "emotes",
                    label: "Emotes",
                    icon: "emote",
                    expanded: false,
                    onClick,
                    buttonRef: { current: null },
                } as any,
                { id: "people", label: "Users list", badge: 3, active: true },
                { id: "voice", label: "Enable microphone", shortcut: "KeyM" },
            ])
        )
    );
    expect(readDock(sent)).toEqual([
        { id: "emotes", label: "Emotes", icon: "emote", expanded: false },
        { id: "people", label: "Users list", active: true, badge: 3 },
        { id: "voice", label: "Enable microphone", shortcut: "KeyM" },
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/onClick|buttonRef/);
});

test("a button's label may name the key and the pad button that press it", () => {
    const of = (keys: unknown) =>
        readDock(
            JSON.parse(
                JSON.stringify({ actions: [{ id: "x", label: "X", keys }] })
            )
        )[0].keys;
    const emotes = { id: "emotes", label: "Emotes", keys: { pad: "button-y" } };
    expect(readDock(dockMessage([emotes as any]))).toEqual([emotes]);
    expect(of({ keyboard: "M", pad: "button-select" })).toEqual({
        keyboard: "M",
        pad: "button-select",
    });
    // Words, chords and markup are not keys.
    expect(of({ keyboard: "Click me", pad: "<b>" })).toBeUndefined();
    expect(of({ keyboard: "Control+W", pad: "button-y" })).toEqual({
        pad: "button-y",
    });
    expect(of("M")).toBeUndefined();
});

test("the page takes only what it can draw safely", () => {
    expect(
        readDock({
            actions: [
                { id: "ok", label: "Fine", icon: "https://elsewhere/x.svg" },
                { id: "ok", label: "Twice" },
                { id: "Bad Id", label: "No" },
                { id: "long", label: "x".repeat(500) },
                { id: "flags", label: "Flags", active: "yes", badge: {} },
                // a world cannot hand out keys the browser needs
                { id: "keys", label: "Keys", shortcut: "Escape" },
                { id: "tab", label: "Tab", shortcut: "KeyT KeyW" },
                null,
            ],
        })
    ).toEqual([
        { id: "ok", label: "Fine" },
        { id: "flags", label: "Flags" },
        { id: "keys", label: "Keys" },
        { id: "tab", label: "Tab" },
    ]);
    expect(readDock({ actions: "nope" })).toEqual([]);
    expect(readDock(null)).toEqual([]);
    expect(
        readDock({
            actions: Array.from({ length: 40 }, (_, i) => ({
                id: `a${i}`,
                label: "A",
            })),
        })
    ).toHaveLength(16);
});
