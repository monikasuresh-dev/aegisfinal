import { DETECTOR } from '@/lib/config'
import type { PixelBuffer } from '@/lib/media/pixels'
import { regionBoxes } from './landmarks'
import type { FaceRegion, Point } from './types'

/** Raw-signal constraints: browser voice processing would erase the jitter and bandwidth cues the detector measures. */
const RAW_AUDIO: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }

export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot access a camera.')
  return navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
    audio: RAW_AUDIO,
  })
}

/** Captures another tab or window, e.g. a running video call. Audio is included when the browser offers it. */
export async function openScreenShare(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('This browser cannot share a tab or window.')
  return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: DETECTOR.targetFps } }, audio: RAW_AUDIO })
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop())
}

/** Downscales the current video frame to the analysis width and returns its pixels. */
export function grabFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): PixelBuffer | null {
  const { videoWidth, videoHeight } = video
  if (!videoWidth || !videoHeight) return null
  const width = DETECTOR.analysisWidth
  const height = Math.max(1, Math.round((videoHeight / videoWidth) * width))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(video, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)
  return { width, height, data }
}

export function putFrame(canvas: HTMLCanvasElement, image: PixelBuffer) {
  if (canvas.width !== image.width || canvas.height !== image.height) {
    canvas.width = image.width
    canvas.height = image.height
  }
  const data = new Uint8ClampedArray(image.data.length)
  data.set(image.data)
  canvas.getContext('2d')?.putImageData(new ImageData(data, image.width, image.height), 0, 0)
}

export interface OverlayStyle {
  flagged: string
  flaggedText: string
  neutral: string
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Picks a label position next to its box that does not cover an already placed
 * label: above, then below, then stepping further out on either side.
 */
export function placeLabel(box: Rect, size: { width: number; height: number }, canvas: { width: number; height: number }, placed: readonly Rect[]): Rect {
  const gap = Math.round(size.height * 0.2)
  const x = Math.min(Math.max(0, box.x), Math.max(0, canvas.width - size.width))
  const above = box.y - size.height - gap
  const below = box.y + box.height + gap
  const step = size.height + gap
  const candidates = [above, below]
  for (let k = 1; k <= 4; k++) candidates.push(above - k * step, below + k * step)
  for (const y of candidates) {
    if (y < 0 || y + size.height > canvas.height) continue
    const rect = { x, y, width: size.width, height: size.height }
    if (!placed.some((other) => intersects(rect, other))) return rect
  }
  return { x, y: Math.max(0, above), width: size.width, height: size.height }
}

/**
 * Draws the face-region outlines. Flagged regions are drawn solid and labelled
 * with non-overlapping tags; the rest are faint so the user can see what is tracked.
 */
export function drawRegions(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly Point[],
  flagged: Partial<Record<FaceRegion, number>>,
  labels: Record<FaceRegion, string>,
  style: OverlayStyle,
) {
  const { width, height } = ctx.canvas
  const boxes = regionBoxes(landmarks)
  const fontSize = Math.max(12, Math.round(width / 56))
  const padX = Math.round(fontSize * 0.4)
  const tagHeight = Math.round(fontSize * 1.5)
  ctx.lineWidth = Math.max(2, width / 320)
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`
  ctx.textBaseline = 'middle'

  const hotRegions: FaceRegion[] = []
  for (const region of Object.keys(boxes) as FaceRegion[]) {
    const box = boxes[region]
    const hot = (flagged[region] ?? 0) > 0
    if (hot) hotRegions.push(region)
    ctx.strokeStyle = hot ? style.flagged : style.neutral
    ctx.setLineDash(hot ? [] : [4, 4])
    ctx.strokeRect(box.x * width, box.y * height, box.width * width, box.height * height)
  }
  ctx.setLineDash([])

  const placed: Rect[] = []
  for (const region of hotRegions) {
    const box = boxes[region]
    const text = labels[region]
    const tag = placeLabel(
      { x: box.x * width, y: box.y * height, width: box.width * width, height: box.height * height },
      { width: ctx.measureText(text).width + padX * 2, height: tagHeight },
      { width, height },
      placed,
    )
    placed.push(tag)
    ctx.fillStyle = style.flagged
    ctx.fillRect(tag.x, tag.y, tag.width, tag.height)
    ctx.fillStyle = style.flaggedText
    ctx.fillText(text, tag.x + padX, tag.y + tag.height / 2)
  }
}
