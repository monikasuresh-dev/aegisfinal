import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { DETECTOR } from '@/lib/config'
import type { PixelBuffer } from '@/lib/media/pixels'
import { grabFrame } from './capture'
import type { Point } from './types'

interface VideoLoopOptions {
  video: HTMLVideoElement
  landmarker: FaceLandmarker
  isActive: () => boolean
  onFrame: (image: PixelBuffer, landmarks: Point[] | null) => void
}

/** Samples the video at the target rate and runs face landmarking. Returns the interval id. */
export function startVideoLoop({ video, landmarker, isActive, onFrame }: VideoLoopOptions): number {
  const canvas = document.createElement('canvas')
  let lastTimestamp = -1
  return window.setInterval(() => {
    if (!isActive() || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
    const image = grabFrame(video, canvas)
    if (!image) return
    // MediaPipe rejects timestamps that do not strictly increase.
    const timestamp = Math.max(lastTimestamp + 1, performance.now())
    lastTimestamp = timestamp
    const detected = landmarker.detectForVideo(canvas, timestamp).faceLandmarks[0]
    onFrame(image, detected ? detected.map(({ x, y }) => ({ x, y })) : null)
  }, 1000 / DETECTOR.targetFps)
}

interface AudioLoopOptions {
  analyser: AnalyserNode
  isActive: () => boolean
  onSamples: (samples: Float32Array) => void
}

/** Reads one analyser window per audio tick. Returns the interval id. */
export function startAudioLoop({ analyser, isActive, onSamples }: AudioLoopOptions): number {
  return window.setInterval(() => {
    if (!isActive()) return
    const samples = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(samples)
    onSamples(samples)
  }, DETECTOR.audioTickMs)
}
