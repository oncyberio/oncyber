/** Metres and seconds. Feed confirmed/interpolated pictures, never feed the
 * result into the next simulation step, collision check or host handoff. */
type Runner = {
    i: number;
    x: number;
    z: number;
    vx: number;
    vz: number;
    act: string;
};
type Picture = {
    phase: string;
    players: readonly Runner[];
    ball: { x: number; z: number; owner: number };
};
type Track = {
    x: number;
    z: number;
    vx: number;
    vz: number;
    dx: number;
    dz: number;
    gap: boolean;
};
type Margin = (player: Runner) => number;

/** The nearest plausible interaction bounds what the viewer can fill in.
 * Reserve a metre around contact and allow for up to 12 m/s of closing
 * speed, or the runner's actual speed if greater. */
function headroom(frame: Picture, player: Runner, margin: Margin) {
    let distance = margin(player);
    const { ball } = frame;
    if (ball.owner !== player.i)
        distance = Math.min(
            distance,
            Math.hypot(player.x - ball.x, player.z - ball.z) - 1
        );
    for (const p of frame.players) {
        if (p.i !== player.i)
            distance = Math.min(
                distance,
                Math.hypot(player.x - p.x, player.z - p.z) - 1
            );
    }
    return Math.max(0, distance);
}

/** A single track per visible runner. A lost picture is different from a
 * stopped runner. Coast a short way in free space, smoothly brake to rest,
 * then retire the visual discrepancy without adding input delay. */
export function createSportsMotion(margin: Margin) {
    const tracks = new Map<number, Track>();
    let corrections = 0,
        coasts = 0,
        snaps = 0,
        peak = 0;
    return {
        reset: () => tracks.clear(),
        stats: () => ({ corrections, coasts, snaps, peak }),
        draw<T extends Picture>(
            frame: T,
            seconds: number,
            /** Time the presentation clock has gone past its last picture. */
            gap = 0,
            /** Skip runners whose own simulation already smooths corrections. */
            skip?: (i: number) => boolean,
            /** A private local simulation already advanced this runner. */
            driven?: (i: number) => boolean
        ): T {
            if (frame.phase !== "play" || !(seconds > 0 && seconds <= 0.1)) {
                tracks.clear();
                return frame;
            }
            const live = new Set<number>();
            let out = frame;
            const players = frame.players.map((p) => {
                if (p.act !== "run" || skip?.(p.i)) return p;
                live.add(p.i);
                const previous = tracks.get(p.i);
                const clearance = headroom(frame, p, margin);
                // Ball ownership stays on its confirmed track. Never invent
                // a dribble, catch or pass in the gap between pictures.
                const local = !!driven?.(p.i);
                const horizon =
                    frame.ball.owner === p.i || local
                        ? 0
                        : Math.min(
                              0.18,
                              clearance / Math.max(12, Math.hypot(p.vx, p.vz))
                          );
                const t = Math.min(horizon, Math.max(0, gap));
                const coast = t > 0 ? t * (1 - (0.5 * t) / horizon) : 0;
                const x = p.x + p.vx * coast,
                    z = p.z + p.vz * coast;
                let dx = 0,
                    dz = 0;
                if (coast && !previous?.gap) coasts++;
                if (previous) {
                    // Use the change in velocity to distinguish real turns
                    // from a discontinuity on arrival of a corrected picture.
                    // Reusing one frozen picture is not a correction.
                    // Otherwise a dribbler can creep through a missing update.
                    const elapsed =
                        gap > 0 && x === previous.x && z === previous.z
                            ? 0
                            : seconds;
                    const ex =
                        previous.x + ((previous.vx + p.vx) * elapsed) / 2 - x;
                    const ez =
                        previous.z + ((previous.vz + p.vz) * elapsed) / 2 - z;
                    const shift = Math.hypot(ex, ez);
                    // At a sprint the 18-tick replay plus a tenth of a
                    // second of buffering can separate the views by 3.6 m.
                    const maxShift = local ? 3.6 : 1.5;
                    if (!coast && shift > 0.045) {
                        peak = Math.max(peak, shift);
                        if (shift <= maxShift) {
                            corrections++;
                            dx = ex;
                            dz = ez;
                        } else {
                            snaps++;
                        }
                    }
                    if (shift <= maxShift) {
                        dx += previous.dx;
                        dz += previous.dz;
                        // Respect the remaining space and retire errors faster
                        // near possible tackles, screens and catches.
                        const amount = Math.hypot(dx, dz);
                        const limit = Math.min(0.65, 0.4 * clearance);
                        // A local runner can switch between a replay and the
                        // older buffer when acknowledgements stall. Pay off
                        // the visual difference at a bounded speed, even when
                        // the nearest opponent has moved into contact.
                        const decay = Math.exp(
                            -seconds * (clearance < 1 ? 28 : 13)
                        );
                        const weight =
                            amount < 0.001 || (local && amount > maxShift)
                                ? 0
                                : local
                                ? Math.max(1 - (seconds * 5) / amount, decay)
                                : Math.min(limit / amount, decay);
                        dx *= weight;
                        dz *= weight;
                    }
                }
                tracks.set(p.i, {
                    x,
                    z,
                    vx: p.vx,
                    vz: p.vz,
                    dx,
                    dz,
                    gap: !!coast,
                });
                if (!coast && !dx && !dz) return p;
                if (out === frame) out = { ...frame };
                if (p.i === frame.ball.owner) {
                    out.ball = {
                        ...frame.ball,
                        x: frame.ball.x + dx,
                        z: frame.ball.z + dz,
                    };
                }
                return { ...p, x: x + dx, z: z + dz };
            });
            for (const key of tracks.keys())
                if (!live.has(key)) tracks.delete(key);
            if (out !== frame) out.players = players;
            return out;
        },
    };
}

/** The referee still steps at full speed. Vary only how often a picture
 * goes out. Send a fresh one immediately on a change of phase or possession. */
export function createPicturePacer() {
    let due = 0,
        phase = "",
        owner = -1;
    return {
        reset() {
            due = 0;
            phase = "";
            owner = -1;
        },
        send(frame: Picture, seconds: number) {
            const changed = phase !== frame.phase || owner !== frame.ball.owner;
            phase = frame.phase;
            owner = frame.ball.owner;
            due -= seconds;
            if (due > 1e-8 && !changed) return false;
            const busy =
                owner < 0 ||
                frame.players.some(
                    (p) =>
                        p.act !== "run" ||
                        (p.i !== owner &&
                            Math.hypot(frame.ball.x - p.x, frame.ball.z - p.z) <
                                2.5)
                );
            const hz = phase !== "play" ? 15 : busy ? 25 : 18;
            due = changed ? 1 / hz : Math.max(0, due + 1 / hz);
            return true;
        },
    };
}
