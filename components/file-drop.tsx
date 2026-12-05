'use client'

import { useState, type DragEvent, type ChangeEvent } from 'react'
import { Upload, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

interface FileDropProps {
  id: string
  label: string
  hint: string
  accept: string
  onFile: (file: File) => void
  disabled?: boolean
  icon?: LucideIcon
  className?: string
}

/**
 * Keyboard- and screen-reader-friendly file picker with drag-and-drop.
 * The native input stays focusable (visually hidden) so Enter/Space open it.
 */
export function FileDrop({ id, label, hint, accept, onFile, disabled = false, icon: Icon = Upload, className }: FileDropProps) {
  const [dragging, setDragging] = useState(false)
  const hintId = `${id}-hint`

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Reset so choosing the same file again still fires a change event.
    event.target.value = ''
    if (file) onFile(file)
  }

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file && !disabled) onFile(file)
  }

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    if (!disabled) setDragging(true)
  }

  return (
    <div className={className}>
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        aria-describedby={hintId}
        onChange={handleChange}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        onDragOver={handleDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        data-dragging={dragging || undefined}
        className={cn(
          'flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-card px-6 py-8 text-center transition-colors',
          'hover:border-primary hover:bg-accent peer-focus-visible:border-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50',
          'data-dragging:border-primary data-dragging:bg-accent',
          disabled && 'pointer-events-none cursor-not-allowed opacity-60',
        )}
      >
        <Icon className="size-6 text-primary" aria-hidden="true" />
        <span className="font-medium">{label}</span>
        <span id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </span>
      </label>
    </div>
  )
}
