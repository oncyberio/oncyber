import { readFileSync } from "fs";
import { join } from "path";
import {
    compactHeight,
    feetAt,
    mediaMatches,
    partyStage,
    poseStyles,
    ringTilt,
    soloPose,
    stageRoom,
    standAt,
    titleWidth,
    type Rect,
} from "./partyStage";
import { portraitStage } from "./display";

/** A desktop, laptops, a tablet both ways, phones both ways, a wide window. */
const windows: [width: number, height: number][] = [
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
    [1366, 768],
    [1280, 640],
    [1024, 768],
    [3440, 1440],
    [1024, 1366],
    [768, 1024],
    [430, 932],
    [393, 852],
    [390, 780],
    [360, 640],
    [320, 568],
    [932, 430],
    [844, 390],
    [667, 375],
];
const parties = [1, 2, 3, 4, 5, 6, 7, 8];
/** A full party with everyone the second, third and fourth pad can add. */
const crowds = [...parties, 9, 10, 11];

const meets = (a: Rect, b: Rect) =>
    a.left + a.width > b.left + 0.01 &&
    b.left + b.width > a.left + 0.01 &&
    a.top + a.height > b.top + 0.01 &&
    b.top + b.height > a.top + 0.01;

describe.each(windows)("in a window of %i by %i", (width, height) => {
    const { horizon, wall, shelf } = stageRoom(width, height);
    /** What has to stay free for the menus, the title and the games. */
    const kept: Rect[] = [
        // The header's row of tools.
        { left: 0, top: 0, width, height: Math.min(52, 0.129 * height) },
        ...(shelf
            ? [
                  {
                      left: 0,
                      top: shelf.top,
                      width: shelf.right,
                      height: height - shelf.top,
                  },
                  {
                      left: 0,
                      top: 0,
                      width: (titleWidth / 100) * width,
                      height: 0.555 * height,
                  },
                  // The row that switches between kinds of galleries.
                  {
                      left: 0,
                      top: shelf.top - 62,
                      width: 0.42 * width,
                      height: 42,
                  },
              ]
            : [{ left: 0, top: 0.55 * height, width, height }]),
    ];

    test("everyone and the + take their own presses, clear of the page", () => {
        for (const expanded of [false, !!shelf])
            for (const people of crowds)
                for (const marker of [false, true]) {
                    const stage = partyStage({
                        width,
                        height,
                        people,
                        marker,
                        expanded,
                    });
                    expect(stage.people).toHaveLength(people);
                    expect(!!stage.marker).toBe(marker);
                    const plus = stage.marker;
                    const label = plus && {
                        left: plus.label.right - Math.min(plus.label.room, 150),
                        top: plus.label.bottom - 30,
                        width: Math.min(plus.label.room, 150),
                        height: 30,
                    };
                    const hits = [
                        ...stage.people.map(({ hit }) => hit),
                        ...(plus ? [plus.hit] : []),
                    ];
                    hits.forEach((hit, index) => {
                        expect(hit.left).toBeGreaterThanOrEqual(0);
                        expect(hit.left + hit.width).toBeLessThanOrEqual(width);
                        for (const other of hits.slice(index + 1))
                            expect(meets(hit, other)).toBe(false);
                        for (const part of kept)
                            expect(meets(hit, part)).toBe(false);
                    });
                    if (!plus) continue;
                    for (const part of kept)
                        expect(meets(label, part)).toBe(false);
                    for (const { hit } of stage.people)
                        expect(meets(label, hit)).toBe(false);
                    if (shelf && people > 1) {
                        // A last chat message raises the shelf by one line.
                        expect(plus.label.bottom).toBeLessThan(shelf.top - 28);
                    }
                    expect(plus.hit.width).toBeGreaterThanOrEqual(44);
                    expect(plus.hit.height).toBeGreaterThanOrEqual(44);
                    expect(plus.label.room).toBeGreaterThanOrEqual(36);
                }
    });

    test("places stay large enough to press", () => {
        for (const people of crowds) {
            const { people: row } = partyStage({ width, height, people });
            // A finger finds 24 pixels. Only eight people and three more
            // controllers on a small phone get a little less.
            const least = people <= 8 ? 26 : 19;
            for (const { hit } of row) {
                expect(hit.width).toBeGreaterThanOrEqual(least);
                expect(hit.height).toBeGreaterThanOrEqual(75);
            }
        }
    });

    test("everyone stands on the floor, seen by one camera", () => {
        for (const people of crowds) {
            const { people: row } = partyStage({ width, height, people });
            const [visitor] = row;
            for (const { x, feet, body } of row) {
                expect(feet).toBeGreaterThan(wall(x));
                // Twice as far is half as tall and half as far below the eye.
                expect(body / visitor.body).toBeCloseTo(
                    (feet - horizon) / (visitor.feet - horizon),
                    6
                );
                expect(body).toBeLessThanOrEqual(visitor.body);
                expect(x).toBeLessThanOrEqual(visitor.x);
            }
        }
    });

    test("the view moves out as people arrive, and back in as they leave", () => {
        const views = parties.map((people) =>
            partyStage({ width, height, people, marker: people < 8 })
        );
        expect(views[0].zoom).toBe(1);
        views.slice(1).forEach((view, index) => {
            const before = views[index];
            // The + at the end of the line leaves with the last place. What
            // that frees may bring the view in by a hair.
            expect(view.zoom).toBeLessThan(before.zoom + 0.02);
            // One step at a time, never a jump.
            expect(view.zoom).toBeGreaterThan(before.zoom * 0.72);
        });
        expect(views[7].zoom).toBeLessThan(0.8);
        expect(views[7].zoom).toBeGreaterThan(0.4);
    });

    test("the + is the next free place, left of everyone", () => {
        const spots = parties.slice(0, -1).map((people) => {
            const stage = partyStage({ width, height, people, marker: true });
            const last = stage.people[people - 1];
            expect(stage.marker.x).toBeLessThan(last.x);
            expect(stage.marker.feet).toBeGreaterThan(wall(stage.marker.x));
            // The words are whole for as long as there is room for them.
            if (people < 3)
                expect(stage.marker.label.room).toBeGreaterThan(120);
            return stage.marker.x;
        });
        // It moves on with the line, until the line takes the whole room.
        expect(spots[1]).toBeLessThan(spots[0]);
        expect(spots[2]).toBeLessThan(spots[1]);
        expect(spots[6]).toBeLessThan(spots[2] + 1);
    });

    test("the visitor alone stands as the stylesheet has it", () => {
        const solo = soloPose(width, height);
        const [visitor] = partyStage({ width, height, people: 1 }).people;
        expect(visitor.x).toBeCloseTo(solo.x);
        expect(visitor.feet).toBeCloseTo(solo.feet);
        expect(visitor.body).toBeCloseTo(solo.body);
    });

    test("a figure in 3D covers its place on the canvas", () => {
        const canvas = {
            left: 0.4 * width,
            top: 0.1 * height,
            width: 0.6 * width,
            height: 0.8 * height,
        };
        const fov = 21;
        const lens = canvas.height / 2 / Math.tan((fov * Math.PI) / 360);
        const across = (x: number, z: number) =>
            canvas.left + canvas.width / 2 + (x * lens) / -z;
        const down = (y: number, z: number) =>
            canvas.top + canvas.height / 2 - (y * lens) / -z;
        const { people } = partyStage({ width, height, people: 8 });
        for (const place of people) {
            const { x, y, z } = standAt(place, canvas, fov, 1.8);
            expect(across(x, z)).toBeCloseTo(place.x);
            expect(down(y, z)).toBeCloseTo(place.feet);
            expect(down(y + 1.8, z)).toBeCloseTo(place.hit.top);
        }
        // Whoever is larger is nearer, and hides whoever is behind.
        const depths = people.map((p) => standAt(p, canvas, fov, 1.8).z);
        expect(Math.max(...depths)).toBe(depths[0]);
    });
});

test.each([
    [1024, 768],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
])(
    "the invite ring sits forward beside the shelf at %i by %i",
    (width, height) => {
        const { shelf, wall } = stageRoom(width, height);
        const { people, marker } = partyStage({
            width,
            height,
            people: 1,
            marker: true,
        });
        expect(marker.feet).toBeGreaterThan(wall(marker.x) + 0.07 * height);
        expect(marker.feet).toBeLessThan(people[0].feet);
        expect(people[0].feet - marker.feet).toBeLessThan(0.07 * height);
        expect(marker.hit.left).toBeGreaterThan(shelf.right);
        expect(marker.label.bottom).toBeLessThan(shelf.top);
        expect(marker.hit.top + marker.hit.height).toBeCloseTo(
            marker.feet + marker.radius * ringTilt
        );
    }
);

test("reads the media queries that the stylesheet uses", () => {
    expect(mediaMatches(portraitStage, 393, 852)).toBe(true);
    expect(mediaMatches(portraitStage, 1024, 1366)).toBe(true);
    expect(mediaMatches(portraitStage, 1440, 900)).toBe(false);
    expect(mediaMatches(portraitStage, 844, 390)).toBe(false);
    expect(mediaMatches(compactHeight, 1280, 640)).toBe(true);
    expect(mediaMatches(compactHeight, 844, 390)).toBe(true);
    expect(mediaMatches(compactHeight, 1440, 900)).toBe(false);
    expect(poseStyles).toContain(
        "--body: min(73dvh, 48vw); --feet: 80%; --center: 86.5%;"
    );
    expect(poseStyles).toContain(`@media ${portraitStage} {`);
    // An unknown feature would hold everywhere, silently.
    for (const [query] of poseStyles.matchAll(/\([a-z-]+\s*:[^)]*\)/g))
        expect(query).toMatch(
            /^\((min|max)-(width|height|aspect-ratio)\s*:\s*[\d.]+(px|\/[\d.]+)?\)$/
        );
});

test("still describes the shelf and the wall of the page", () => {
    // stageRoom repeats these numbers. Change them together.
    const missing = (name: string, parts: string[]) => {
        const source = readFileSync(join(__dirname, name), "utf8");
        return parts.filter((part) => !source.includes(part));
    };
    const shell = missing("styles.ts", [
        "--foot: clamp(92px, 12.35dvh, 164px);",
        "--bottom: max(env(safe-area-inset-bottom), 1.2dvh);",
        "--tile: clamp(90px, min(8.8vw, 14.5dvh), 216px);",
        "--size: calc(var(--tile) * 1.22);",
        "margin-block: -29px;",
        "padding: 43px 7vw 43px var(--pad);",
        "--tile: 14.2dvh;",
        "--foot: 68px;",
        "--foot: 55px;",
        "calc(var(--foot) + var(--bottom) + 28px)",
        "width: ${shelfWidth}%;",
        "width: calc(${titleWidth}vw - var(--pad));",
    ]);
    const wall = missing("display.ts", [
        "(cssHeight < 740 ? 105 : 131) / cssHeight",
        ": 0.164,",
        "bottom = mobile ? 0.46 : 0.572;",
        "const lens = 0.81;",
    ]);
    // The feet of a still and of a live figure.
    expect(feetAt).toBe(0.9555);
    const figures = missing("AvatarStyles.ts", ["${feetAt * 100}%"]);
    expect({ shell, wall, figures }).toEqual({
        shell: [],
        wall: [],
        figures: [],
    });
});
