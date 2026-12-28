import type { MovementState } from "../../../multiplayer/protocol/movement";
import type { LobbyPose } from "./LobbyConnection";
import { jumpCountAfter, type MotionPoint } from "./LobbyMotionStore";

// Identity belongs to the authenticated pair, never to the datagram. The
// on-wire clock is only for ordering and pacing, never for authority time.
export const MOTION_BYTES = 16;
export function writeMotion(
    view: DataView,
    at: number,
    state: MovementState,
    yaw: number
) {
    view.setUint32(0, at, true);
    view.setInt16(4, Math.round(state.x * 100), true);
    view.setInt16(6, Math.round(state.z * 100), true);
    view.setUint16(8, Math.round(state.y * 1000), true);
    view.setInt16(10, Math.round(state.rotation * 10000), true);
    const c = Math.cos(yaw),
        s = Math.sin(yaw);
    view.setInt8(12, Math.round((c * state.vx + s * state.vz) * 20));
    view.setInt8(13, Math.round((c * state.vz - s * state.vx) * 20));
    view.setInt8(14, Math.round(state.vy * 10));
    view.setInt8(15, state.animation);
}

export type PeerSample = { points: MotionPoint[]; target: number };
export class LobbyPeerTrack {
    private stamp = 0;
    private arrival = -Infinity;
    private jitter = 0;
    private anchorAt = -Infinity;
    private anchor?: LobbyPose;
    private readonly sample: PeerSample = { points: [], target: 0 };

    confirm(pose: LobbyPose, now: number) {
        this.anchor = pose;
        this.anchorAt = now;
        const last = this.sample.points.at(-1);
        if (last && !this.plausible(last, now)) this.sample.points.length = 0;
    }

    private plausible(p: LobbyPose, now: number) {
        // A fresh server reference is essential. Idle actors only get a
        // heartbeat every two seconds. Never extend a moving trail that far.
        const age = now - this.anchorAt;
        const a = this.anchor;
        if (!a || age > 2500) return false;
        const idle = Math.hypot(a.vx, a.vz, a.vy) < 0.02;
        if (age > 650 && !idle) return false;
        const allowance = Math.min(
            2.6,
            1.1 + 0.0055 * Math.min(age, idle ? 100 : 300)
        );
        return (
            Math.hypot(a.x - p.x, a.z - p.z) <= allowance &&
            Math.abs(a.y - p.y) <= allowance
        );
    }

    push(data: ArrayBuffer, now: number) {
        if (!(data instanceof ArrayBuffer) || data.byteLength !== MOTION_BYTES)
            return false;
        const d = new DataView(data);
        const stamp = d.getUint32(0, true);
        const elapsed = (stamp - this.stamp) >>> 0;
        const interval = now - this.arrival;
        const points = this.sample.points;
        const previous = points.at(-1);
        if (previous && (!elapsed || elapsed >= 0x80000000)) return false;
        const y = d.getUint16(8, true) / 1000;
        const point: MotionPoint = {
            x: d.getInt16(4, true) / 100,
            z: d.getInt16(6, true) / 100,
            y,
            rotation: d.getInt16(10, true) / 10000,
            floor: y === 0,
            vx: d.getInt8(12) / 20,
            vz: d.getInt8(13) / 20,
            vy: d.getInt8(14) / 10,
            animation: d.getInt8(15),
            time: now,
        };
        if (
            Math.abs(point.x) > 200 ||
            Math.abs(point.z) > 200 ||
            y > 3 ||
            Math.abs(point.rotation) > 3.142 ||
            point.animation < -1 ||
            Math.hypot(point.vx, point.vz) > 5.44 ||
            Math.abs(point.vy) > 12 ||
            !this.plausible(point, now)
        )
            return false;
        if (previous && interval < 450) {
            if (
                elapsed > 700 ||
                elapsed < 10 ||
                Math.hypot(point.x - previous.x, point.z - previous.z) >
                    0.18 + 0.0056 * elapsed ||
                Math.abs(point.y - previous.y) > 0.18 + 0.012 * elapsed
            )
                return false;
            // Reconstruct the sender's intervals without trusting its clock.
            // Bound both drift and the backlog of late, bunched packets.
            const time = previous.time + elapsed;
            if (time < now - 135 || time > now + 135) return false;
            point.time = Math.min(now, time + 0.5);
            if (point.time <= previous.time) return false;
            this.jitter +=
                (Math.min(60, Math.abs(interval - elapsed)) - this.jitter) *
                0.12;
        } else {
            points.length = 0;
            this.jitter = 0;
        }
        point.jumpCount = jumpCountAfter(points.at(-1), point);
        points.push(point);
        if (points.length > 10) points.shift();
        this.stamp = stamp;
        this.arrival = now;
        return true;
    }

    read(now: number): PeerSample | undefined {
        const sample = this.sample;
        const last = sample.points.at(-1);
        if (sample.points.length < 3 || !last || !this.plausible(last, now))
            return;
        const idle = Math.hypot(last.vx, last.vy, last.vz) < 0.02;
        if (now - this.arrival > (idle ? 350 : 145)) return;
        sample.target = Math.max(
            sample.target,
            now - Math.min(105, 40 + 2 * this.jitter)
        );
        return sample;
    }
}
