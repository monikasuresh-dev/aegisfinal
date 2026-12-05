/** Orthonormal 8x8 DCT-II used by the watermark, cloak and JPEG simulation. */

const N = 8
const BASIS = (() => {
  const m = new Float64Array(64)
  for (let k = 0; k < N; k++) {
    const scale = k === 0 ? Math.sqrt(1 / N) : Math.sqrt(2 / N)
    for (let n = 0; n < N; n++) m[k * N + n] = scale * Math.cos(((2 * n + 1) * k * Math.PI) / (2 * N))
  }
  return m
})()

/** Zig-zag scan order: ZIGZAG[i] is the row-major index of the i-th coefficient. */
export const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47,
  55, 62, 63,
] as const

const scratch = new Float64Array(64)

/** Forward DCT: out = C · block · Cᵀ. `block` and `out` may be the same array. */
export function dct8x8(block: Float64Array, out: Float64Array = block): Float64Array {
  for (let k = 0; k < N; k++) {
    for (let x = 0; x < N; x++) {
      let sum = 0
      for (let n = 0; n < N; n++) sum += BASIS[k * N + n] * block[n * N + x]
      scratch[k * N + x] = sum
    }
  }
  for (let k = 0; k < N; k++) {
    for (let l = 0; l < N; l++) {
      let sum = 0
      for (let x = 0; x < N; x++) sum += scratch[k * N + x] * BASIS[l * N + x]
      out[k * N + l] = sum
    }
  }
  return out
}

/** Inverse DCT: out = Cᵀ · coef · C. */
export function idct8x8(coef: Float64Array, out: Float64Array = coef): Float64Array {
  for (let n = 0; n < N; n++) {
    for (let l = 0; l < N; l++) {
      let sum = 0
      for (let k = 0; k < N; k++) sum += BASIS[k * N + n] * coef[k * N + l]
      scratch[n * N + l] = sum
    }
  }
  for (let n = 0; n < N; n++) {
    for (let x = 0; x < N; x++) {
      let sum = 0
      for (let l = 0; l < N; l++) sum += scratch[n * N + l] * BASIS[l * N + x]
      out[n * N + x] = sum
    }
  }
  return out
}
