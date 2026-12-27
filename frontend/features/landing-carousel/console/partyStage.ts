import { portraitStage } from "./display";

/**
 * Where everyone stands beside the screen: the visitor in front on the right,
 * the rest of the party in a line that goes back to the left, and the invite
 * beside the visitor's shoes. The view moves out as people arrive and in
 * again as they leave. The screen, the games and the menus never move for it.
 *
 * Everything here is arithmetic on the window's size, in CSS pixels of the
 * stage, so that it can be tested without a page. AvatarStage.tsx draws it.
 */

/** How much of the window the shelf and the title over it may use, in
 * percent. They keep to it whoever is there, so neither moves for a party. */
export const shelfWidth = 69;
export const titleWidth = 56;

export const compactHeight =
    "(max-height:660px) and (min-width:791px), (max-height:510px) and (min-width:540px)";
export const smallPhone =
    "(max-height:740px) and (max-width:790px) and (min-height:511px)";

/** The visitor alone. A later row wins, as in a stylesheet. */
interface Pose {
    media?: string;
    /** Height of the picture: at most this much of the height and width. */
    tall?: readonly [dvh: number, vw?: number];
    /** Where the feet meet the floor, and the middle of the body, in percent. */
    feet?: number;
    center?: number;
}
export const poses: readonly Pose[] = [
    { tall: [73, 48], feet: 80, center: 86.5 },
    { media: compactHeight, tall: [70], feet: 78 },
    {
        media: "(min-width: 791px) and (min-aspect-ratio: 9/10) and (max-aspect-ratio: 7/5)",
        tall: [70, 53],
        feet: 77,
        center: 87.5,
    },
    { media: portraitStage, tall: [41, 70], feet: 54, center: 77 },
    {
        media: "(min-width: 791px) and (max-aspect-ratio: 9/10)",
        tall: [36],
        feet: 48.5,
    },
    {
        media: "(max-width: 790px) and (min-height: 741px) and (max-height: 835px)",
        tall: [36, 70],
        feet: 52.5,
    },
    { media: smallPhone, tall: [33], feet: 53 },
];

/** The same poses for the stylesheet, which paints the first frame. */
export const poseStyles = poses
    .map(({ media, tall, feet, center }) => {
        const body =
            tall &&
            (tall[1] ? `min(${tall[0]}dvh, ${tall[1]}vw)` : `${tall[0]}dvh`);
        const rules = [
            body && `--body: ${body};`,
            feet && `--feet: ${feet}%;`,
            center && `--center: ${center}%;`,
        ]
            .filter(Boolean)
            .join(" ");
        return media ? `@media ${media} { ${rules} }` : rules;
    })
    .join("\n");

/** Whether a media query made of widths, heights and aspect ratios holds. */
export function mediaMatches(query: string, width: number, height: number) {
    const feature =
        /\((min|max)-(width|height|aspect-ratio)\s*:\s*([\d.]+)(?:px|\/([\d.]+))?\)/g;
    return query.split(",").some((part) =>
        [...part.matchAll(feature)].every(([, bound, name, top, under]) => {
            const value = { width, height }[name] ?? width / height;
            const limit = Number(top) / Number(under ?? 1);
            return bound === "min" ? value >= limit : value <= limit;
        })
    );
}

/** The visitor alone, in pixels. */
export function soloPose(width: number, height: number) {
    const { tall, feet, center } = poses.reduce<Pose>(
        (pose, row) =>
            !row.media || mediaMatches(row.media, width, height)
                ? { ...pose, ...row }
                : pose,
        {}
    );
    return {
        x: (center / 100) * width,
        feet: (feet / 100) * height,
        body: Math.min(
            (tall[0] / 100) * height,
            tall[1] ? (tall[1] / 100) * width : Infinity
        ),
    };
}

const clamp = (low: number, value: number, high: number) =>
    Math.max(low, Math.min(value, high));

/**
 * The parts of the page around the stage that it has to know: the wall that
 * display.ts paints and the shelf as styles.ts sizes it. A test compares the
 * numbers with those files.
 */
export function stageRoom(width: number, height: number) {
    const portrait = mediaMatches(portraitStage, width, height);
    // The wall is a cylinder around the viewer. Its middle is at eye level.
    const top = portrait
        ? clamp(0.194, (height < 740 ? 105 : 131) / height, 0.3)
        : 0.164;
    const bottom = portrait ? 0.46 : 0.572;
    const horizon = ((top + bottom) / 2) * height;
    const reach = ((bottom - top) / 2) * height;
    /** Where the wall meets the floor at this point across the window. */
    const wall = (x: number) =>
        horizon + reach * Math.hypot(1, ((x * 2) / width - 1) * 0.81);
    if (portrait) return { horizon, wall };
    const compact = mediaMatches(compactHeight, width, height);
    const foot = !compact
        ? clamp(92, 0.1235 * height, 164)
        : height <= 510
        ? 55
        : 68;
    const tile = compact
        ? 0.142 * height
        : clamp(90, Math.min(0.088 * width, 0.145 * height), 216);
    return {
        horizon,
        wall,
        /** The shelf's right edge, and the top of its selected game. */
        shelf: {
            right: (shelfWidth / 100) * width,
            top: height - foot - 0.012 * height - 14 - 1.22 * tile,
        },
    };
}

export interface Rect {
    left: number;
    top: number;
    width: number;
    height: number;
}
/** Where one person stands. */
export interface Place {
    /** The middle of the body, and the floor under the feet. */
    x: number;
    feet: number;
    /** Height of the picture, which has a little air above and below. */
    body: number;
    /** The part of the stage that takes a press for this person alone. */
    hit: Rect;
    /** The widest a name may be, and whether it sits a line higher. */
    room: number;
    raised: boolean;
}
export interface Marker {
    /** The middle of the ring on the floor, and half its width. */
    x: number;
    feet: number;
    radius: number;
    hit: Rect;
    /** The words over it end here, and may be this wide. */
    label: { right: number; bottom: number; room: number };
}
export interface PartyStage {
    /** 1 for the visitor alone, less as the view moves out. */
    zoom: number;
    /** The visitor first, then everyone else from right to left. */
    people: Place[];
    marker?: Marker;
}

/** Where the feet are in a picture of a person, from its top. */
export const feetAt = 0.9555;
/** Air above the head, as a fraction of the picture height. */
const airAbove = 0.07;
/** The room each person gets when there is plenty, and in a full party. */
const loose = 0.3;
const close = 0.224;
/** How flat a ring on the floor looks. */
export const ringTilt = 0.3;
/** Keep the floor mark legible in a narrow column. */
export const minRingHeight = 24;
export const inviteCaptionWidth = 60;
/** Height of the words over the ring, and the least the ring takes across. */
const labelHeight = 30;
const touch = 44;
/** The shelf moves up this much to show the last chat message under it. */
const messageLine = 28;
/** A name takes about this much. Narrower places use two lines in turn. */
const nameWidth = 90;

export function partyStage({
    width,
    height,
    titleTop,
    people,
    wide = [],
    marker = false,
    expanded = false,
}: {
    width: number;
    height: number;
    /** Top of the title in portrait, measured with the game shelf. */
    titleTop?: number;
    /** Everyone on the stage, the visitor included. */
    people: number;
    /** Profile and non-Regular models need a wider place in the line. */
    wide?: readonly boolean[];
    /** Whether someone can still be invited. */
    marker?: boolean;
    /** The shelf shows as a grid, and takes the height above it as well. */
    expanded?: boolean;
}): PartyStage {
    const solo = soloPose(width, height);
    const { horizon, wall, shelf } = stageRoom(width, height);
    const halfBody = wide[0] ? 0.3 : 0.14;
    if (wide[0]) {
        // Keep the profile camera's margin on the outside and leave a
        // full tap target beside even a broad model's feet.
        const left = shelf
            ? shelf.right + Math.max(touch + 8, width * 0.055)
            : 0;
        solo.body = Math.min(solo.body, (width - left) / (2 * halfBody));
        const radius = halfBody * solo.body;
        solo.x = clamp(left + radius, solo.x, width - radius);
    }
    /** How far to the left it may reach, and to the right: the pencil. */
    const start = !shelf
        ? 0.03 * width
        : expanded
        ? shelf.right + 0.006 * width
        : ((titleWidth + 0.5) / 100) * width;
    const edge = width - Math.max(0.045 * width, 40);
    // On wide screens the + has a place of its own between the shelf
    // and the visitor. In portrait it needs a column beside the party.
    const places = people + (marker && !shelf ? 1 : 0);
    // In a phone held sideways there may be only a few pixels of floor
    // visible between the wall and the top of the shelf.
    const shallow = height < 360;
    const floor = (x: number) => wall(x) + (shallow ? 0.005 : 0.012) * height;
    // The line goes from the visitor's feet back to the floor behind the
    // shelf, and from there along the wall. On a tablet held upright the wall
    // comes further down at the left than the visitor stands alone.
    const front =
        people > 1 ? Math.max(solo.feet, floor(start) + 5) : solo.feet;
    const title = clamp(0.5 * height, titleTop ?? Infinity, 0.55 * height);
    const far = shelf
        ? shelf.top - messageLine - 0.01 * height
        : Math.min(front - 0.025 * height, title - 4);
    const step = (shelf ? 0.02 : 0.006) * height;

    function line(body: number, right: number, spread: number) {
        const first = right - halfBody * body;
        // Everyone left of here has to stay off the shelf.
        const turn = shelf ? 0.768 * width : Math.min(0.45 * width, first - 1);
        function stand(x: number, index: number) {
            const along = clamp(0, (first - x) / (first - turn), 1);
            // At the back every other person stands a step behind.
            const behind =
                along === 1 && index % 2 && index < people ? step : 0;
            const feet = clamp(
                floor(x),
                front + (far - front) * along - behind,
                front
            );
            // Bodies get smaller with the distance, as the wall does.
            const size = (body * (feet - horizon)) / (front - horizon);
            let column = (wide[index] ? 0.56 : spread) * size;
            if (index === 0 && shelf && marker) {
                const room = first - shelf.right - touch - 4;
                column = Math.min(column, Math.max(touch, 2 * room));
            }
            // When the final guest fills the +, keep its space so the
            // camera doesn't zoom back in on a now larger party.
            if (!shelf && index === places - 1)
                column = Math.max(column, spread * body, touch);
            return { x, feet, body: size, column };
        }
        const row = [stand(first, 0)];
        while (row.length < places) {
            const before = row[row.length - 1];
            let next = stand(before.x - before.column, row.length);
            // The size depends on the place, and the place on the size.
            for (let pass = 0; pass < 6; pass++)
                next = stand(
                    before.x - (before.column + next.column) / 2,
                    row.length
                );
            row.push(next);
        }
        const last = row[row.length - 1];
        return { row, body, left: last.x - last.column / 2 };
    }
    /** The largest value between the two that fits, or the smallest one. */
    function fit(
        low: number,
        high: number,
        attempt: (value: number) => ReturnType<typeof line>
    ) {
        let best = attempt(low);
        for (let pass = 0; pass < 20; pass++) {
            const middle = (low + high) / 2;
            const next = attempt(middle);
            if (next.left >= start) {
                low = middle;
                best = next;
            } else high = middle;
        }
        return best;
    }

    // Back the camera away with each arrival, in progressively smaller
    // steps. Fit to the actual room if a narrow window needs more space.
    const distance = height < 440 ? 0.15 : 0.22;
    const body = solo.body / Math.sqrt(1 + distance * (people - 1));
    const soloEdge = solo.x + halfBody * solo.body;
    let party = line(body, soloEdge, shelf ? 0.24 : loose);
    if (people > 1) {
        const right = Math.max(edge, soloEdge);
        const preferred = Math.min(soloEdge + width * 0.015, right);
        party = line(body, preferred, loose);
        if (party.left < start) {
            const room = Math.min(right, preferred + start - party.left);
            party = fit(close, loose, (spread) => line(body, room, spread));
            if (party.left < start)
                party = fit(0.1 * body, body, (size) =>
                    line(size, right, close)
                );
        }
    }

    const stood = party.row.slice(0, people);
    const lines = people > 2 && stood[people - 1].column < nameWidth;

    return {
        zoom: party.body / solo.body,
        people: stood.map(({ x, feet, body, column }, index) => {
            const tall = (feetAt - airAbove) * body;
            return {
                x,
                feet,
                body,
                hit: {
                    left: x - column / 2,
                    top: feet - tall,
                    width: column,
                    height: tall,
                },
                room: (lines ? 1.9 : 1.1) * column,
                raised: lines && index % 2 === 0,
            };
        }),
        marker: marker ? markerAt() : undefined,
    };

    function markerAt(): Marker {
        // Keep the whole tap target between the shelf and the visitor.
        const beside = shelf ? stood[0] : stood[people - 1];
        const reach = shelf ? shelf.right + 4 : 8;
        // Anchor to the neighbouring feet, even on an ultrawide display.
        // A Regular's stance spans about a quarter of its portrait height.
        const limit = shelf ? Math.min(0.86 * height, height - 58) : title;
        let right = beside.x - beside.column / 2;
        if (shelf) {
            // In a short landscape window, slide past the first pair of
            // shoes with no space for a full tap target below them.
            for (const guest of stood.slice(1)) {
                if (guest.feet + touch + 6 <= limit) break;
                right = Math.min(right, guest.x - guest.column / 2);
            }
        }
        const column = shelf
            ? clamp(touch, party.body * 0.25, right - reach)
            : party.row[people].column;
        const room = shelf ? column : right - reach;
        const radius = 0.44 * column;
        const flat = Math.max(minRingHeight / 2, radius * ringTilt);
        const above =
            room > inviteCaptionWidth
                ? flat + (shallow ? 4 : 10) + labelHeight
                : touch - flat;
        // Aim at ankle height. If a guest stands in that column, keep
        // even the top of the caption clear of their shoes.
        let feet = front - 0.06 * party.body;
        if (shelf) {
            // Beyond a 16:9 desktop, give the invite a fifth of the extra
            // width. Keep it close to the avatar and clear of the shelf.
            const extra = width - Math.max(1440, (16 * height) / 9);
            right -= clamp(
                0,
                extra / 5,
                Math.min(0.07 * party.body, right - column - reach)
            );
            for (const guest of stood.slice(1)) {
                if (guest.x + guest.column / 2 <= right - column) break;
                const below = guest.feet + 6 + above;
                // A full caption can be taller than the minimum tap target.
                // If it won't fit below the shoes, clear them on the left.
                if (extra > 0 && below + flat > limit) {
                    right = clamp(
                        reach + column,
                        guest.x - guest.column / 2,
                        right
                    );
                    continue;
                }
                feet = Math.max(feet, below);
            }
        }
        const x = right - column / 2;
        feet = Math.min(Math.max(floor(x), feet), limit - flat);
        const top = feet - above;
        return {
            x,
            feet,
            radius,
            hit: {
                left: x - column / 2,
                top,
                width: column,
                height: above + flat,
            },
            label: { right, bottom: top + labelHeight, room },
        };
    }
}

/**
 * Where a figure `tall` units high stands in front of a camera that looks
 * straight ahead, so that it covers its place on a canvas. Everyone shares
 * the camera, so whoever is nearer covers whoever is behind.
 */
export function standAt(
    { x, feet, body }: Pick<Place, "x" | "feet" | "body">,
    canvas: Rect,
    fov: number,
    tall: number
) {
    const unit = ((feetAt - airAbove) * body) / tall;
    const lens = canvas.height / 2 / Math.tan((fov * Math.PI) / 360);
    return {
        x: (x - canvas.left - canvas.width / 2) / unit,
        y: (canvas.top + canvas.height / 2 - feet) / unit,
        z: -lens / unit,
    };
}

/**
 * How many of the others move, by what the device can carry. Each one is a
 * rig of its own, so the rest stand as stills, starting from the farthest.
 */
export const livingFigures = (phone: boolean, slow: boolean) =>
    phone ? 2 : slow ? 4 : 10;
