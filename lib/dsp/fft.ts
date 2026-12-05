/** In-place iterative radix-2 complex FFT. `re.length` must be a power of two. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length
  if (n !== im.length || (n & (n - 1)) !== 0) throw new Error('FFT size must be a power of two')
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len
    const half = len >> 1
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(angle * k)
      const wi = Math.sin(angle * k)
      for (let i = k; i < n; i += len) {
        const b = i + half
        const xr = re[b] * wr - im[b] * wi
        const xi = re[b] * wi + im[b] * wr
        re[b] = re[i] - xr
        im[b] = im[i] - xi
        re[i] += xr
        im[i] += xi
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
  }
}

export function nextPow2(n: number): number {
  return 2 ** Math.ceil(Math.log2(Math.max(1, n)))
}

/** Periodic Hann window (sums to a constant under 75% overlap). */
export function hann(size: number): Float64Array {
  const w = new Float64Array(size)
  for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)
  return w
}

/** Power spectrum |X(k)|^2 for k in [0, n/2] of a real frame (zero-padded to `size`). */
export function powerSpectrum(frame: ArrayLike<number>, size: number, window?: Float64Array): Float64Array {
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const len = Math.min(frame.length, size)
  for (let i = 0; i < len; i++) re[i] = frame[i] * (window ? window[i] : 1)
  fft(re, im)
  const out = new Float64Array(size / 2 + 1)
  for (let k = 0; k <= size / 2; k++) out[k] = re[k] * re[k] + im[k] * im[k]
  return out
}
