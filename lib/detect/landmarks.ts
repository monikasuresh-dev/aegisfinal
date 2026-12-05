import type { Box, FaceRegion, Point } from './types'

/** Indices into MediaPipe Face Landmarker's 478-point mesh. */
export const LANDMARKS = {
  /** Eye contour p1..p6 for the eye aspect ratio (outer, upper×2, inner, lower×2). */
  eyeA: [33, 160, 158, 133, 153, 144],
  eyeB: [362, 385, 387, 263, 373, 380],
  upperLipInner: 13,
  lowerLipInner: 14,
  mouthLeft: 61,
  mouthRight: 291,
  forehead: 151,
  foreheadTop: 10,
  leftCheek: 50,
  rightCheek: 280,
  chin: 152,
  faceLeft: 234,
  faceRight: 454,
  noseTip: 1,
  faceOval: [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
    172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  ],
} as const

export const MIN_LANDMARKS = 468

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Eye aspect ratio (Soukupová & Čech, 2016): ~0.3 open, < 0.2 closed. */
export function eyeAspectRatio(points: readonly Point[], indices: readonly number[]): number {
  const [p1, p2, p3, p4, p5, p6] = indices.map((i) => points[i])
  const width = distance(p1, p4)
  return width > 0 ? (distance(p2, p6) + distance(p3, p5)) / (2 * width) : 0
}

export function boundingBox(points: readonly Point[]): Box {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** Boxes (normalised to the same space as the landmarks) used to draw region highlights. */
export function regionBoxes(points: readonly Point[]): Record<FaceRegion, Box> {
  const faceWidth = distance(points[LANDMARKS.faceLeft], points[LANDMARKS.faceRight])
  const around = (p: Point, w: number, h = w): Box => ({ x: p.x - w / 2, y: p.y - h / 2, width: w, height: h })
  const eyes = boundingBox([...LANDMARKS.eyeA, ...LANDMARKS.eyeB].map((i) => points[i]))
  const mouth = boundingBox([LANDMARKS.mouthLeft, LANDMARKS.mouthRight, 0, 17].map((i) => points[i]))
  const pad = faceWidth * 0.06
  const jawPoints = LANDMARKS.faceOval.slice(9, 28).map((i) => points[i])
  return {
    forehead: around(points[LANDMARKS.forehead], faceWidth * 0.5, faceWidth * 0.22),
    eyes: { x: eyes.x - pad, y: eyes.y - pad, width: eyes.width + pad * 2, height: eyes.height + pad * 2 },
    leftCheek: around(points[LANDMARKS.leftCheek], faceWidth * 0.24),
    rightCheek: around(points[LANDMARKS.rightCheek], faceWidth * 0.24),
    mouth: { x: mouth.x - pad, y: mouth.y - pad, width: mouth.width + pad * 2, height: mouth.height + pad * 2 },
    jawline: boundingBox(jawPoints),
  }
}
