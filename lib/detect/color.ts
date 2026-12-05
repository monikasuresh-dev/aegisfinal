import type { Rgb } from './types'

export type Lab = readonly [number, number, number]

function srgbToLinear(channel: number): number {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function labCurve(t: number): number {
  return t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116
}

/** sRGB (0–255) → CIE L*a*b* under D65. */
export function rgbToLab([r, g, b]: Rgb): Lab {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  const x = (0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047
  const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
  const z = (0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883
  const fx = labCurve(x)
  const fy = labCurve(y)
  const fz = labCurve(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

/**
 * Colour difference with lightness down-weighted (kL = 2, as in CIE94 textiles):
 * uneven lighting changes brightness across a face far more than it changes hue,
 * while a pasted face usually differs in hue and saturation.
 */
export function skinDeltaE(a: Rgb, b: Rgb): number {
  const [l1, a1, b1] = rgbToLab(a)
  const [l2, a2, b2] = rgbToLab(b)
  return Math.hypot((l1 - l2) / 2, a1 - a2, b1 - b2)
}
