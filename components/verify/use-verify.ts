'use client'

import { useCallback, useRef, useState } from 'react'
import { sniffMime, validateMediaFile, type MediaKind, type SniffedMime } from '@/lib/media/validate'
import { inspectMedia, type Inspection } from '@/lib/pipeline/inspect'
import { errorMessage } from '@/lib/ui/presentation'

export interface VerifiedFile {
  name: string
  inspection: Inspection
}

/** Sidecar stamps are tiny JSON files; anything larger is rejected before it is read. */
const MAX_SIDECAR_BYTES = 16 * 1024

function kindOf(mime: SniffedMime | null, reportedType: string): MediaKind {
  if (mime === 'video/mp4' || mime === 'video/quicktime') return 'video'
  // WebM is used for both voice recordings and videos; the browser's reported type breaks the tie.
  if (mime === 'video/webm') return reportedType.startsWith('audio/') ? 'audio' : 'video'
  return mime?.startsWith('audio/') ? 'audio' : 'image'
}

async function readSidecar(file: File): Promise<string> {
  if (file.size === 0 || file.size > MAX_SIDECAR_BYTES) throw new Error('That does not look like an Aegis stamp (.aegis.json).')
  return file.text()
}

/**
 * Verifies dropped files one at a time; a newer file supersedes a check still in flight.
 * Videos pause after selection so their detached `.aegis.json` stamp can be added.
 */
export function useVerify() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verified, setVerified] = useState<VerifiedFile | null>(null)
  const [pendingVideo, setPendingVideo] = useState<File | null>(null)
  const latestRequest = useRef(0)

  const run = useCallback(async (file: File, kind: MediaKind, sidecarFile: File | null) => {
    const request = ++latestRequest.current
    setBusy(true)
    setError(null)
    setVerified(null)
    try {
      const validation = await validateMediaFile(file, kind)
      if (!validation.ok) throw new Error(validation.error)
      const [bytes, sidecarText] = await Promise.all([
        file.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
        sidecarFile ? readSidecar(sidecarFile) : Promise.resolve(null),
      ])
      const inspection = await inspectMedia(bytes, { sidecarText })
      if (request === latestRequest.current) {
        setVerified({ name: file.name, inspection })
        setPendingVideo(null)
      }
    } catch (err) {
      if (request === latestRequest.current) setError(errorMessage(err, 'This file could not be checked.'))
    } finally {
      if (request === latestRequest.current) setBusy(false)
    }
  }, [])

  const verify = useCallback(
    async (file: File) => {
      const mime = sniffMime(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
      const kind = kindOf(mime, file.type)
      if (kind === 'video') {
        latestRequest.current++
        setError(null)
        setVerified(null)
        setPendingVideo(file)
        return
      }
      setPendingVideo(null)
      await run(file, kind, null)
    },
    [run],
  )

  const attachStamp = useCallback(
    (stamp: File | null) => {
      if (pendingVideo) void run(pendingVideo, 'video', stamp)
    },
    [pendingVideo, run],
  )

  const reset = useCallback(() => {
    latestRequest.current++
    setBusy(false)
    setError(null)
    setVerified(null)
    setPendingVideo(null)
  }, [])

  return { busy, error, verified, pendingVideo, verify, attachStamp, reset }
}
