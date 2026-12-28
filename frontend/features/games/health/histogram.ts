/** Counts in fixed steps, so a percentile needs no list of samples. */
export class Histogram {
    private counts: Uint32Array;
    private total = 0;

    /** The last step also holds everything past `max`. */
    constructor(private step: number, max: number) {
        this.counts = new Uint32Array(Math.round(max / step) + 1);
    }

    add(value: number) {
        if (!(value >= 0)) return;
        const at = Math.round(value / this.step);
        this.counts[Math.min(this.counts.length - 1, at)]++;
        this.total++;
    }

    /** Null when nothing was added. */
    quantile(q: number): number | null {
        let rank = Math.ceil(this.total * q);
        if (!rank) return null;
        for (let i = 0; i < this.counts.length; i++)
            if ((rank -= this.counts[i]) <= 0) return i * this.step;
        return null;
    }

    clear() {
        this.counts.fill(0);
        this.total = 0;
    }
}
