'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { drawRegions, putFrame, type OverlayStyle } from '@/lib/detect/capture'
import { FACE_REGION_LABELS, type FaceRegion } from '@/lib/detect/types'
import type { PixelBuffer } from '@/lib/media/pixels'
import { cn } from '@/lib/utils'
import type { FrameState } from './use-live-detector'

interface DetectorStageProps {
  videoRef: RefObject<HTMLVideoElement | null>
  frameRef: RefObject<FrameState>
  active: boolean
  starting: boolean
  alert: boolean
  regions: Partial<Record<FaceRegion, number>>
  simulatedFace: boolean
}

const MAX_PIXEL_RATIO = 2

function overlayStyle(): OverlayStyle {
  const root = getComputedStyle(document.documentElement)
  return {
    flagged: root.getPropertyValue('--danger').trim(),
    flaggedText: root.getPropertyValue('--danger-foreground').trim(),
    neutral: root.getPropertyValue('--muted-foreground').trim(),
  }
}

/**
 * The video plus a canvas overlay drawn on every animation frame from the
 * latest analysed frame, so region boxes track the face without React renders.
 */
export function DetectorStage({ videoRef, frameRef, active, starting, alert, regions, simulatedFace }: DetectorStageProps) {
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const regionsRef = useRef(regions)
  const [aspect, setAspect] = useState(4 / 3)

  useEffect(() => {
    regionsRef.current = regions
  }, [regions])

  useEffect(() => {
    const overlay = overlayRef.current
    const ctx = overlay?.getContext('2d')
    if (!active || !overlay || !ctx) return
    const style = overlayStyle()
    const scratch = document.createElement('canvas')
    let painted: PixelBuffer | null = null
    let raf = 0

    const draw = () => {
      raf = requestAnimationFrame(draw)
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1)
      const width = Math.round(overlay.clientWidth * ratio)
      const height = Math.round(overlay.clientHeight * ratio)
      if (!width || !height) return
      if (overlay.width !== width || overlay.height !== height) {
        overlay.width = width
        overlay.height = height
      }
      ctx.clearRect(0, 0, width, height)
      const { landmarks, swapped } = frameRef.current
      if (swapped) {
        if (swapped !== painted) {
          putFrame(scratch, swapped)
          painted = swapped
        }
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(scratch, 0, 0, width, height)
      }
      if (landmarks) drawRegions(ctx, landmarks, regionsRef.current, FACE_REGION_LABELS, style)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [active, frameRef])

  const updateAspect = () => {
    const video = videoRef.current
    if (video?.videoWidth && video.videoHeight) setAspect(video.videoWidth / video.videoHeight)
  }

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-xl border-2 bg-foreground transition-colors',
        alert ? 'border-danger' : 'border-transparent',
      )}
      style={{ aspectRatio: aspect }}
    >
      <video
        ref={videoRef}
        playsInline
        aria-label="Video being analysed"
        onLoadedMetadata={updateAspect}
        onResize={updateAspect}
        className="absolute inset-0 size-full object-fill"
      />
      <canvas ref={overlayRef} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />

      {starting && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 bg-foreground/80 text-sm text-background">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Starting source and loading the face model…
        </div>
      )}

      {simulatedFace && (
        <span className="absolute top-3 left-3 rounded-md bg-background/90 px-2 py-1 text-xs font-medium text-foreground">
          Simulated face swap, shown as the detector sees it
        </span>
      )}

      {alert && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-danger px-4 py-3 text-danger-foreground motion-safe:animate-in motion-safe:slide-in-from-bottom-4">
          <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
          <span className="font-semibold">Possible deepfake</span>
          <span className="text-sm">Flagged regions are outlined.</span>
        </div>
      )}
    </div>
  )
}
