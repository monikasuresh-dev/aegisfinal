'use client'

import { useCallback, useRef, useState } from 'react'
import { getSigningIdentity } from '@/lib/crypto/keys'
import { readVideoMetadata, type VideoMetadata } from '@/lib/media/browser'
import { validateMediaFile } from '@/lib/media/validate'
import { inspectMedia, type Inspection } from '@/lib/pipeline/inspect'
import { shieldVideo, type VideoShieldResult } from '@/lib/pipeline/shield'
import { errorMessage } from '@/lib/ui/presentation'

export interface VideoShieldOutcome {
  name: string
  metadata: VideoMetadata
  result: VideoShieldResult
  selfCheck: Inspection
}

/** Signs a video's exact bytes and immediately re-verifies the stamp it produced. */
export function useVideoShield() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<VideoShieldOutcome | null>(null)
  const latestRequest = useRef(0)

  const sign = useCallback(async (file: File) => {
    const request = ++latestRequest.current
    setBusy(true)
    setError(null)
    setOutcome(null)
    try {
      const validation = await validateMediaFile(file, 'video')
      if (!validation.ok) throw new Error(validation.error)
      const [bytes, metadata, identity] = await Promise.all([
        file.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
        readVideoMetadata(file),
        getSigningIdentity(),
      ])
      const result = await shieldVideo({ bytes, media: metadata, identity })
      const selfCheck = await inspectMedia(bytes, { sidecarText: result.sidecar })
      if (request === latestRequest.current) setOutcome({ name: file.name, metadata, result, selfCheck })
    } catch (err) {
      if (request === latestRequest.current) setError(errorMessage(err, 'The video could not be signed.'))
    } finally {
      if (request === latestRequest.current) setBusy(false)
    }
  }, [])

  const reset = useCallback(() => {
    latestRequest.current++
    setBusy(false)
    setError(null)
    setOutcome(null)
  }, [])

  return { busy, error, outcome, sign, reset }
}
