'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { LIMITS } from '@/lib/config'
import { getSigningIdentity } from '@/lib/crypto/keys'
import { decodeImageFile, encodePng } from '@/lib/media/browser'
import type { PixelBuffer } from '@/lib/media/pixels'
import { validateMediaFile } from '@/lib/media/validate'
import { detectFaceBox, loadImageEmbedder } from '@/lib/ml/vision'
import { inspectMedia, type Inspection } from '@/lib/pipeline/inspect'
import { shieldImage, type ImageShieldResult } from '@/lib/pipeline/shield'
import type { CloakProgress } from '@/lib/shield/image-cloak'
import { errorMessage } from '@/lib/ui/presentation'

export interface LoadedImage {
  image: PixelBuffer
  name: string
  downscaled: boolean
}

export interface ImageShieldOutcome {
  result: ImageShieldResult
  /** The protected file re-verified from its encoded bytes, proving the stamp round-trips. */
  selfCheck: Inspection
  modelRequested: boolean
  modelUsed: boolean
}

export type ImageShieldStage = 'idle' | 'decoding' | 'ready' | 'loading-model' | 'cloaking' | 'signing' | 'done'

export interface ImageShieldOptions {
  epsilon: number
  useModel: boolean
}

export function useImageShield() {
  const [stage, setStage] = useState<ImageShieldStage>('idle')
  const [source, setSource] = useState<LoadedImage | null>(null)
  const [progress, setProgress] = useState<CloakProgress | null>(null)
  const [outcome, setOutcome] = useState<ImageShieldOutcome | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const loadFile = useCallback(async (file: File) => {
    abortRef.current?.abort()
    setError(null)
    setOutcome(null)
    setProgress(null)
    setStage('decoding')
    try {
      const validation = await validateMediaFile(file, 'image')
      if (!validation.ok) throw new Error(validation.error)
      const { image, downscaled } = await decodeImageFile(file)
      if (Math.min(image.width, image.height) < LIMITS.minImageSide) {
        throw new Error(`Image is too small. Each side must be at least ${LIMITS.minImageSide} px.`)
      }
      setSource({ image, name: file.name, downscaled })
      setStage('ready')
    } catch (err) {
      setSource(null)
      setStage('idle')
      setError(errorMessage(err, 'The image could not be opened.'))
    }
  }, [])

  const run = useCallback(
    async ({ epsilon, useModel }: ImageShieldOptions) => {
      if (!source) return
      const controller = new AbortController()
      abortRef.current = controller
      setError(null)
      setOutcome(null)
      setProgress(null)
      try {
        setStage(useModel ? 'loading-model' : 'cloaking')
        const [embedder, face] = useModel
          ? await Promise.all([loadImageEmbedder(), detectFaceBox(source.image)])
          : [null, null]
        const identity = await getSigningIdentity()
        controller.signal.throwIfAborted()
        setStage('cloaking')
        const result = await shieldImage({
          image: source.image,
          epsilon,
          embedder,
          face: embedder ? face : null,
          identity,
          encodePng,
          onProgress: setProgress,
          signal: controller.signal,
        })
        setStage('signing')
        const selfCheck = await inspectMedia(result.file)
        controller.signal.throwIfAborted()
        setOutcome({ result, selfCheck, modelRequested: useModel, modelUsed: embedder !== null })
        setStage('done')
      } catch (err) {
        setStage('ready')
        if (!controller.signal.aborted) setError(errorMessage(err, 'Shielding failed.'))
      } finally {
        if (abortRef.current === controller) abortRef.current = null
      }
    },
    [source],
  )

  const cancel = useCallback(() => abortRef.current?.abort(), [])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    setSource(null)
    setOutcome(null)
    setProgress(null)
    setError(null)
    setStage('idle')
  }, [])

  const busy = stage === 'decoding' || stage === 'loading-model' || stage === 'cloaking' || stage === 'signing'

  return { stage, busy, source, progress, outcome, error, loadFile, run, cancel, reset }
}
