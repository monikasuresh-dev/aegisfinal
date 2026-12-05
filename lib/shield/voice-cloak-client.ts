import type { VoiceCloakRequest, VoiceCloakResponse } from '@/lib/workers/voice-cloak-protocol'
import { cloakVoice, type VoiceCloakProgress, type VoiceCloakResult } from './audio-cloak'

export type VoiceCloaker = (
  samples: Float32Array,
  sampleRate: number,
  onProgress?: (progress: VoiceCloakProgress) => void,
) => Promise<VoiceCloakResult>

/** Runs the cloak on the calling thread. Used in tests and when workers are unavailable. */
export const inlineVoiceCloaker =
  (random?: () => number): VoiceCloaker =>
  async (samples, sampleRate, onProgress) =>
    cloakVoice(samples, sampleRate, { random, onProgress })

/**
 * Runs the speaker-targeted optimiser in a dedicated worker so the page stays
 * responsive; the worker is terminated after each run (or on abort) to free its memory.
 */
export const workerVoiceCloaker =
  (signal?: AbortSignal): VoiceCloaker =>
  (samples, sampleRate, onProgress) => {
    if (typeof Worker === 'undefined') return inlineVoiceCloaker()(samples, sampleRate, onProgress)
    return new Promise<VoiceCloakResult>((resolve, reject) => {
      const worker = new Worker(new URL('../workers/voice-cloak.worker.ts', import.meta.url), {
        type: 'module',
        name: 'aegis-voice-cloak',
      })
      const finish = () => {
        worker.terminate()
        signal?.removeEventListener('abort', onAbort)
      }
      const onAbort = () => {
        finish()
        reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      worker.onmessage = (event: MessageEvent<VoiceCloakResponse>) => {
        const message = event.data
        if (message.type === 'progress') return onProgress?.(message.progress)
        finish()
        if (message.type === 'done') resolve(message.result)
        else reject(new Error(message.message))
      }
      worker.onerror = (event) => {
        finish()
        reject(new Error(event.message || 'Voice cloak worker crashed'))
      }
      const request: VoiceCloakRequest = { samples: samples.slice(), sampleRate }
      worker.postMessage(request, [request.samples.buffer])
    })
  }
