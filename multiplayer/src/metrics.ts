import { monitorEventLoopDelay } from "perf_hooks";

// What a server costs and carries, for the arena and the lobby world
// (docs/telemetry.md): one JSON line a minute and the same numbers on
// request. Totals only. No player, room, address or message is in it.

export interface Load {
    players: number;
    rooms: number;
}
/** Since the process started, for a server that counts them. */
export interface Traffic {
    receivedBytes: number;
    sentBytes: number;
}
type Env = Record<string, string | undefined>;

/** The build that runs: the image's tag on Fly, or RELEASE_TAG. */
export function releaseTag(env: Env = process.env) {
    const tag = env.RELEASE_TAG || env.FLY_IMAGE_REF?.split(/[:@]/).pop() || "";
    return /^[\w.-]{1,64}$/.test(tag) ? tag : "unknown";
}

/** Match packets the room carries itself, because no link did. */
class Relayed {
    messages = 0;
    deliveries = 0;
    bytesIn = 0;
    bytesOut = 0;
    /** One packet of `size` characters of JSON, passed to `to` players. */
    add(size: number, to: number) {
        this.messages++;
        this.deliveries += to;
        this.bytesIn += size;
        this.bytesOut += size * to;
    }
}
export const relayed = { party: new Relayed(), table: new Relayed() };

const MB = 1024 * 1024;
/** Node measures from one tick of its timer to the next, this included. */
const TICK_MS = 20;
const tenth = (value: number) => Math.round(value * 10) / 10;

export class ServerMetrics {
    private delay = monitorEventLoopDelay({ resolution: TICK_MS });
    private cpu = process.cpuUsage();
    private at = process.hrtime.bigint();
    private peak = 0;
    private peakEver = 0;
    private lines = 0;
    private timers: NodeJS.Timeout[] = [];
    private last: object | null = null;

    constructor(private service: string, private load: () => Load | Promise<Load>, private options: { traffic?: () => Promise<Traffic>; write?: (line: string) => void; env?: Env } = {}) {}

    /** Looks at the head count every 5 s; writes and starts over each minute. */
    start() {
        this.delay.enable();
        this.timers = [setInterval(() => void this.sample().catch(() => {}), 5000), setInterval(() => void this.minute().catch(() => {}), 60_000)];
        // Never what keeps a stopping process alive.
        for (const timer of this.timers) timer.unref();
        return this;
    }
    stop() {
        this.timers.forEach(clearInterval);
        this.delay.disable();
    }

    private async sample() {
        const load = await this.load();
        this.peak = Math.max(this.peak, load.players);
        this.peakEver = Math.max(this.peakEver, load.players);
        return load;
    }
    private async measure() {
        const { env = process.env, traffic } = this.options;
        const load = await this.sample();
        const bytes = traffic && (await traffic());
        const cpu = process.cpuUsage(this.cpu);
        const seconds = Number(process.hrtime.bigint() - this.at) / 1e9;
        const { rss, heapUsed } = process.memoryUsage();
        const late = (percentile: number) => tenth(Math.max(0, (this.delay.percentile(percentile) || 0) / 1e6 - TICK_MS));
        return {
            service: this.service,
            release: releaseTag(env),
            region: env.FLY_REGION || "local",
            uptimeSeconds: Math.round(process.uptime()),
            windowSeconds: Math.round(seconds),
            // Of one core, every thread of the process together.
            cpuPercent: seconds ? tenth(((cpu.user + cpu.system) / 1e6 / seconds) * 100) : 0,
            rssMb: tenth(rss / MB),
            heapMb: tenth(heapUsed / MB),
            loopDelayMs: { p50: late(50), p99: late(99) },
            ...load,
            ...bytes,
            peakPlayers: this.peak,
            peakPlayersSinceStart: this.peakEver,
            relayed: { party: { ...relayed.party }, table: { ...relayed.table } },
        };
    }
    /** Now, and the last whole minute. */
    async read() {
        return { now: await this.measure(), lastMinute: this.last };
    }
    private async minute() {
        const last = await this.measure();
        this.last = last;
        this.cpu = process.cpuUsage();
        this.at = process.hrtime.bigint();
        this.delay.reset();
        const busy = this.peak > 0;
        this.peak = last.players;
        // An empty server says so four times an hour.
        if (busy || this.lines++ % 15 === 0) (this.options.write ?? console.log)("[metrics] " + JSON.stringify(last));
    }
}
