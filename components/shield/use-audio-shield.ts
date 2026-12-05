'use client'

import { useCallback, useEffect, useState } from 'react'
import { LIMITS } from '@/lib/config'
import { getSigningIdentity } from '@/lib/crypto/keys'
import { decodeAudioFile } from '@/lib/media/browser'
import { validateMediaFile } from '@/lib/media/validate'
import { encodeWav, floatToPcm16 } from '@/lib/media/wav'
import { inspectMedia, type Inspection } from '@/lib/pipeline/inspect'
import { shieldAudio, type AudioShieldResult } from '@/lib/pipeline/shield'
import type { VoiceCloakProgress } from '@/lib/shield/audio-cloak'
import { workerVoiceCloaker } from '@/lib/shield/voice-cloak-client'
import { errorMessage } from '@/lib/ui/presentation'

export interface LoadedAudio {
  samples: Float32Array
  sampleRate: number
  durationSec: number
  name: string
  /** Playable WAV of the decoded original, for A/B listening. */
  url: string
}

export interface AudioShieldOutcome {
  result: AudioShieldResult
  selfCheck: Inspection
  url: string
}

export type AudioShieldStage = 'idle' | 'decoding' | 'ready' | 'shielding' | 'done'

function wavUrl(bytes: Uint8Array<ArrayBuffer>): string {
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
}

export function useAudioShield() {
  const [stage, setStage] = useState<AudioShieldStage>('idle')
  const [progress, setProgress] = useState<VoiceCloakProgress | null>(null)
  const [source, setSource] = useState<LoadedAudio | null>(null)
  const [outcome, setOutcome] = useState<AudioShieldOutcome | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url) }, [source])
  useEffect(() => () => { if (outcome) URL.revokeObjectURL(outcome.url) }, [outcome])

  const loadFile = useCallback(async (file: Blob, name: string) => {
    setError(null)
    setOutcome(null)
    setStage('decoding')
    try {
      const validation = await validateMediaFile(file, 'audio')
      if (!validation.ok) throw new Error(validation.error)
      const { samples, sampleRate } = await decodeAudioFile(file)
      const durationSec = samples.length / sampleRate
      if (durationSec < LIMITS.minAudioSeconds) throw new Error(`Clip is too short. Use at least ${LIMITS.minAudioSeconds} s of audio.`)
      if (durationSec > LIMITS.maxAudioSeconds) throw new Error(`Clip is too long. The limit is ${LIMITS.maxAudioSeconds} s.`)
      setSource({ samples, sampleRate, durationSec, name, url: wavUrl(encodeWav(floatToPcm16(samples), sampleRate)) })
      setStage('ready')
    } catch (err) {
      setSource(null)
      setStage('idle')
      setError(errorMessage(err, 'The audio could not be opened.'))
    }
  }, [])

  const run = useCallback(async () => {
    if (!source) return
    setError(null)
    setOutcome(null)
    setProgress(null)
    setStage('shielding')
    try {
      const identity = await getSigningIdentity()
      const result = await shieldAudio({
        samples: source.samples,
        sampleRate: source.sampleRate,
        identity,
        cloak: workerVoiceCloaker(),
        onProgress: setProgress,
      })
      const selfCheck = await inspectMedia(result.file)
      setOutcome({ result, selfCheck, url: wavUrl(result.file) })
      setStage('done')
    } catch (err) {
      setStage('ready')
      setError(errorMessage(err, 'Shielding failed.'))
    }
  }, [source])

  const reset = useCallback(() => {
    setSource(null)
    setOutcome(null)
    setError(null)
    setStage('idle')
  }, [])

  const busy = stage === 'decoding' || stage === 'shielding'

  return { stage, busy, progress, source, outcome, error, loadFile, run, reset }
}
