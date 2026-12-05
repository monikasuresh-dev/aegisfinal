'use client'

import { useEffect, useRef } from 'react'
import { paintToCanvas } from '@/lib/media/browser'
import type { PixelBuffer } from '@/lib/media/pixels'
import { cn } from '@/lib/utils'

interface PixelCanvasProps {
  image: PixelBuffer
  label: string
  className?: string
}

/** Renders an in-memory pixel buffer without round-tripping through an encoded file. */
export function PixelCanvas({ image, label, className }: PixelCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (ref.current) paintToCanvas(ref.current, image)
  }, [image])

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      width={image.width}
      height={image.height}
      className={cn('h-auto w-full rounded-lg bg-muted', className)}
    />
  )
}
