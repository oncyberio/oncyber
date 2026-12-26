import {
    LUNA_BASKETBALL_AVATARS,
    LUNA_REGULARS,
    LUNA_STAFF_AVATARS,
    isLunaRegular,
    lunaArrivalAvatar,
    lunaPickerHides,
} from "./lunaAvatars";

const memory = () => {
    const kept = new Map<string, string>();
    return {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
    };
};

test("the park's picker leaves out its workers and the CC0 set only", () => {
    for (const id of [...LUNA_STAFF_AVATARS, "cool-pan", "cool-steak"])
        expect(lunaPickerHides(id)).toBe(true);
    for (const id of ["regulars-summer", "regulars-haze", "clay-pup", "mfer"])
        expect(lunaPickerHides(id)).toBe(false);
});

test("the Regulars are Summer and her friends, never a worker", () => {
    const ids = LUNA_REGULARS.map((avatar) => avatar.id);
    expect(ids[0]).toBe("regulars-summer");
    expect(ids).toHaveLength(10);
    for (const id of LUNA_STAFF_AVATARS) expect(ids).not.toContain(id);
});

test("a Regular stays as they are, by path or full address", () => {
    expect(isLunaRegular("/models/regulars/haze.vrm")).toBe(true);
    expect(isLunaRegular("/models/regulars/shirts/3/haze.vrm")).toBe(true);
    expect(isLunaRegular("/models/regulars/shirts/9/haze.vrm")).toBe(false);
    expect(isLunaRegular("https://oncyber.com/models/regulars/haze.vrm")).toBe(
        true
    );
    expect(lunaArrivalAvatar("/models/regulars/summer.vrm", memory())).toBe(
        null
    );
    expect(isLunaRegular("/models/regulars/pip.vrm")).toBe(false);
});

test("the basketball players are there to pick, never by chance", () => {
    const turned = LUNA_REGULARS.map((avatar) => avatar.id);
    expect(LUNA_BASKETBALL_AVATARS).toHaveLength(5);
    for (const id of LUNA_BASKETBALL_AVATARS) {
        const url = `/models/regulars/${id.slice("regulars-".length)}.vrm`;
        expect(isLunaRegular(url)).toBe(true);
        expect(lunaPickerHides(id)).toBe(false);
        expect(lunaArrivalAvatar(url, memory())).toBe(null);
        expect(turned).not.toContain(id);
    }
});

test("anyone else turns into one Regular, the same one next time", () => {
    const storage = memory();
    const first = lunaArrivalAvatar(
        "https://cyber.mypinata.cloud/ipfs/Qm/cool-pan.glb",
        storage,
        () => 0.15
    );
    expect(first?.id).toBe(LUNA_REGULARS[1].id);
    const again = lunaArrivalAvatar(
        "https://cdn.example/mine.vrm",
        storage,
        () => 0.95
    );
    expect(again?.id).toBe(first?.id);
    expect(lunaArrivalAvatar(undefined, null, () => 0.999)?.id).toBe(
        LUNA_REGULARS[9].id
    );
});
