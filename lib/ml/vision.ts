import type { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { ASSETS } from '@/lib/config'
import type { PixelBuffer } from '@/lib/media/pixels'
import { boxFromLandmarks, type FaceBox } from '@/lib/shield/face-region'
import type { Embedder } from '@/lib/shield/image-cloak'

/**
 * Lazy, cached MediaPipe loaders. The module is imported dynamically so its
 * ~30 MB WASM runtime is only fetched by pages that actually need it, and all
 * assets are served from this origin (no third-party requests).
 */

type WasmFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>

let fileset: Promise<WasmFileset> | null = null
let landmarker: Promise<FaceLandmarker> | null = null
let embedder: Promise<Embedder> | null = null

const vision = () => import('@mediapipe/tasks-vision')

const MEDIAPIPE_INFO_LOG = /^INFO: Created TensorFlow Lite/

/**
 * The MediaPipe WASM runtime prints its TFLite delegate notice through
 * console.error, which the Next.js dev overlay reports as an app error.
 * Only that exact informational line is dropped; real errors pass through.
 */
function silenceRuntimeInfoLog() {
  const original = console.error
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && MEDIAPIPE_INFO_LOG.test(args[0])) return
    original(...args)
  }
}

function loadFileset(): Promise<WasmFileset> {
  if (!fileset) silenceRuntimeInfoLog()
  fileset ??= vision().then(({ FilesetResolver: resolver }) => resolver.forVisionTasks(ASSETS.wasmBase))
  return fileset
}

/** Tries the GPU delegate first and falls back to CPU when WebGL is unavailable. */
async function withDelegateFallback<T>(create: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await create('GPU')
  } catch {
    return create('CPU')
  }
}

async function createLandmarker(runningMode: 'VIDEO' | 'IMAGE' = 'VIDEO'): Promise<FaceLandmarker> {
  const [{ FaceLandmarker: Task }, files] = await Promise.all([vision(), loadFileset()])
  return withDelegateFallback((delegate) =>
    Task.createFromOptions(files, {
      baseOptions: { modelAssetPath: ASSETS.faceLandmarkerModel, delegate },
      runningMode,
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    }),
  )
}

export function loadFaceLandmarker(): Promise<FaceLandmarker> {
  const pending = landmarker ?? createLandmarker()
  landmarker = pending
  pending.catch(() => {
    if (landmarker === pending) landmarker = null
  })
  return pending
}

let stillLandmarker: Promise<FaceLandmarker> | null = null

/**
 * Finds the main face in a still photo so the cloak can target it. A separate
 * IMAGE-mode task is used so it never disturbs the live detector's timestamps.
 * Resolves to null when there is no face or the model cannot load.
 */
export async function detectFaceBox(image: PixelBuffer): Promise<FaceBox | null> {
  const pending = stillLandmarker ?? createLandmarker('IMAGE')
  stillLandmarker = pending
  try {
    const task = await pending
    const points = task.detect(toImageData(image)).faceLandmarks[0]
    return points ? boxFromLandmarks(points) : null
  } catch {
    if (stillLandmarker === pending) stillLandmarker = null
    return null
  }
}

function toImageData(image: PixelBuffer): ImageData {
  const data = new Uint8ClampedArray(image.width * image.height * 4)
  data.set(image.data)
  return new ImageData(data, image.width, image.height)
}

async function createEmbedder(): Promise<Embedder> {
  const [{ ImageEmbedder: Task }, files] = await Promise.all([vision(), loadFileset()])
  const task = await withDelegateFallback((delegate) =>
    Task.createFromOptions(files, {
      baseOptions: { modelAssetPath: ASSETS.imageEmbedderModel, delegate },
      runningMode: 'IMAGE',
      l2Normalize: true,
    }),
  )
  return {
    async embed(image) {
      const vector = task.embed(toImageData(image)).embeddings[0]?.floatEmbedding
      if (!vector) throw new Error('Image embedder returned no embedding')
      return Float32Array.from(vector)
    },
  }
}

/** Resolves to null when the model cannot load; callers then fall back to the model-free cloak. */
export async function loadImageEmbedder(): Promise<Embedder | null> {
  const pending = embedder ?? createEmbedder()
  embedder = pending
  try {
    return await pending
  } catch {
    if (embedder === pending) embedder = null
    return null
  }
}
