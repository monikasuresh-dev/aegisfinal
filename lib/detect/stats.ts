/** Small numeric helpers shared by the detector signals. */

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function mean(values: ArrayLike<number>): number {
  if (values.length === 0) return 0
  let sum = 0
  for (let i = 0; i < values.length; i++) sum += values[i]
  return sum / values.length
}

export function std(values: ArrayLike<number>): number {
  if (values.length < 2) return 0
  const m = mean(values)
  let sq = 0
  for (let i = 0; i < values.length; i++) sq += (values[i] - m) ** 2
  return Math.sqrt(sq / values.length)
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** Pearson correlation of two equal-length series (0 when either is flat). */
export function correlation(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length)
  if (n < 3) return 0
  let ma = 0
  let mb = 0
  for (let i = 0; i < n; i++) {
    ma += a[i]
    mb += b[i]
  }
  ma /= n
  mb /= n
  let cov = 0
  let va = 0
  let vb = 0
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma
    const db = b[i] - mb
    cov += da * db
    va += da * da
    vb += db * db
  }
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 0
}

/**
 * Linearly resamples irregular (t, value) samples onto a uniform grid of `rate` Hz
 * between `start` and `end`. Returns an empty array when there is too little data.
 */
export function resampleUniform(
  times: readonly number[],
  values: readonly number[],
  start: number,
  end: number,
  rate: number,
): Float64Array {
  const count = Math.floor(((end - start) / 1000) * rate)
  if (times.length < 2 || count < 2) return new Float64Array(0)
  const out = new Float64Array(count)
  let j = 0
  for (let i = 0; i < count; i++) {
    const t = start + (i * 1000) / rate
    while (j < times.length - 2 && times[j + 1] < t) j++
    const t0 = times[j]
    const t1 = times[j + 1]
    const w = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0
    out[i] = values[j] * (1 - w) + values[j + 1] * w
  }
  return out
}

/** Removes the least-squares linear trend in place. */
export function detrend(values: Float64Array): Float64Array {
  const n = values.length
  if (n < 2) return values
  const mx = (n - 1) / 2
  const my = mean(values)
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (i - mx) * (values[i] - my)
    den += (i - mx) ** 2
  }
  const slope = den ? num / den : 0
  for (let i = 0; i < n; i++) values[i] -= my + slope * (i - mx)
  return values
}

/**
 * Maps a value to suspicion when it leaves the natural range [lo, hi], measured
 * on a log scale so halving and doubling count equally. Inside the range: 0.
 * Exactly at the edge: `edge`. One `octave` factor beyond the edge: 1.
 */
export function outOfRangeSuspicion(value: number, lo: number, hi: number, octave = 1.6, edge = 0.4): number {
  if (!(value > 0)) return 1
  const distance = value < lo ? Math.log(lo / value) : value > hi ? Math.log(value / hi) : -1
  if (distance < 0) return 0
  return clamp01(edge + ((1 - edge) * distance) / Math.log(octave))
}

/** Maps "lower is worse" measurements: >= `good` → 0, <= `bad` → 1, linear in between. */
export function lowValueSuspicion(value: number, bad: number, good: number): number {
  return clamp01((good - value) / (good - bad))
}
