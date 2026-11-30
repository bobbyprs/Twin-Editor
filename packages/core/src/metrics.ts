import type { MetricSummary } from "./types";

/** Fixed-size ring buffer of samples with percentile summaries. O(1) record. */
export class SampleWindow {
  private readonly buf: Float64Array;
  private count = 0;
  private next = 0;

  constructor(size = 256) {
    this.buf = new Float64Array(size);
  }

  record(ms: number): void {
    this.buf[this.next] = ms;
    this.next = (this.next + 1) % this.buf.length;
    if (this.count < this.buf.length) this.count++;
  }

  summary(): MetricSummary {
    if (this.count === 0) return { p50: 0, p95: 0, max: 0, samples: 0 };
    const sorted = Array.from(this.buf.subarray(0, this.count)).sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
    return { p50: at(0.5), p95: at(0.95), max: sorted[sorted.length - 1]!, samples: this.count };
  }
}

export const now: () => number = typeof performance !== "undefined" ? () => performance.now() : () => Date.now();
