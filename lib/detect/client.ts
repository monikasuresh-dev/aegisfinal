import { SNAPSHOT_INTERVAL_MS, type DetectorRequest, type DetectorResponse } from '@/lib/workers/protocol'
import { DetectorSession } from './session'
import type { DetectorOptions, DetectorSnapshot, VideoFeatures } from './types'

export interface DetectorClient {
  start(options: DetectorOptions): void
  pushVideo(features: VideoFeatures): void
  /** Ownership of `samples` is transferred to the worker. */
  pushAudio(t: number, samples: Float32Array, sampleRate: number): void
  stop(): void
  dispose(): void
  readonly mode: 'worker' | 'inline'
}

type Listener = (snapshot: DetectorSnapshot) => void
type ErrorListener = (message: string) => void

/**
 * Runs the detector off the main thread when Web Workers are available, and
 * falls back to an identical in-page session otherwise.
 */
export function createDetectorClient(onSnapshot: Listener, onError: ErrorListener): DetectorClient {
  try {
    if (typeof Worker === 'undefined') throw new Error('Workers unavailable')
    return workerClient(onSnapshot, onError)
  } catch {
    return inlineClient(onSnapshot)
  }
}

function workerClient(onSnapshot: Listener, onError: ErrorListener): DetectorClient {
  const worker = new Worker(new URL('../workers/detector.worker.ts', import.meta.url), { type: 'module', name: 'aegis-detector' })
  worker.onmessage = (event: MessageEvent<DetectorResponse>) => {
    if (event.data.type === 'snapshot') onSnapshot(event.data.snapshot)
    else onError(event.data.message)
  }
  worker.onerror = (event) => onError(event.message || 'Detector worker crashed')
  const send = (message: DetectorRequest, transfer: Transferable[] = []) => worker.postMessage(message, transfer)
  return {
    mode: 'worker',
    start: (options) => send({ type: 'start', options }),
    pushVideo: (features) => send({ type: 'video', features }),
    pushAudio: (t, samples, sampleRate) => send({ type: 'audio', t, samples, sampleRate }, [samples.buffer]),
    stop: () => send({ type: 'stop' }),
    dispose: () => worker.terminate(),
  }
}

function inlineClient(onSnapshot: Listener): DetectorClient {
  const session = new DetectorSession()
  let timer: ReturnType<typeof setInterval> | null = null
  const stop = () => {
    session.handle({ type: 'stop' })
    if (timer !== null) clearInterval(timer)
    timer = null
  }
  return {
    mode: 'inline',
    start: (options) => {
      session.start(options)
      timer ??= setInterval(() => {
        const snapshot = session.snapshot()
        if (snapshot) onSnapshot(snapshot)
      }, SNAPSHOT_INTERVAL_MS)
    },
    pushVideo: (features) => session.pushVideo(features),
    pushAudio: (t, samples, sampleRate) => session.pushAudio(t, samples, sampleRate),
    stop,
    dispose: stop,
  }
}
