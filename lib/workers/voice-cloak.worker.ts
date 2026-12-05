/// <reference lib="webworker" />
import { mulberry32 } from '@/lib/dsp/prng'
import { cloakVoice } from '@/lib/shield/audio-cloak'
import type { VoiceCloakRequest, VoiceCloakResponse } from './voice-cloak-protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope
const reply = (message: VoiceCloakResponse, transfer: Transferable[] = []) => scope.postMessage(message, transfer)

scope.onmessage = (event: MessageEvent<VoiceCloakRequest>) => {
  const { samples, sampleRate, seed } = event.data
  try {
    const result = cloakVoice(samples, sampleRate, {
      random: seed === undefined ? Math.random : mulberry32(seed),
      onProgress: (progress) => reply({ type: 'progress', progress }),
    })
    reply({ type: 'done', result }, [result.samples.buffer])
  } catch (err) {
    reply({ type: 'error', message: err instanceof Error ? err.message : 'Voice cloak failed' })
  }
}
