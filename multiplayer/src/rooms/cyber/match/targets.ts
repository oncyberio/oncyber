import { randomBytes } from "crypto";

const TOTAL = 5;
const RADIUS = 75;
export const ROUND_MS = 15_000;

/** A tiny server referee. Coordinates are integers on a 1000 square board.
 * Only the current target leaves the room. The seed, server timestamps and
 * shots fully determine a round. This does not prove a human took the shots. */
export class TargetRound {
    readonly id = randomBytes(16).toString("hex");
    private index = 0;
    private score = 0;

    constructor(readonly started: number, private readonly seed = randomBytes(TOTAL * 4)) {}

    private point() {
        const coordinate = (i: number) => RADIUS + Math.floor((this.seed.readUInt16BE(i) * (1001 - 2 * RADIUS)) / 65536);
        return { x: coordinate(this.index * 4), y: coordinate(this.index * 4 + 2) };
    }

    target(now: number) {
        return { op: "target", round: this.id, index: this.index, total: TOTAL, score: this.score, ...this.point(), radius: RADIUS, remainingMs: this.started + ROUND_MS - now };
    }

    /** One shot per target. Out-of-order shots never advance the round. */
    shoot(index: unknown, x: unknown, y: unknown, now: number) {
        if (now < this.started || now >= this.started + ROUND_MS || this.index >= TOTAL || index !== this.index || typeof x !== "number" || typeof y !== "number" || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 1000 || y < 0 || y > 1000) return false;
        const target = this.point();
        if ((x - target.x) ** 2 + (y - target.y) ** 2 <= RADIUS ** 2) this.score++;
        this.index++;
        return true;
    }

    get complete() {
        return this.index === TOTAL;
    }
    end() {
        return { op: "end", round: this.id, total: TOTAL, score: this.score };
    }
}
