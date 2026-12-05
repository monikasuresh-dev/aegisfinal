import { FUSION } from '@/lib/config'
import type { DetectorStatus } from '@/lib/detect/types'
import type { Verdict } from '@/lib/provenance/verdict'

/** Semantic colour roles shared by every status indicator in the UI. */
export type Tone = 'safe' | 'warn' | 'danger' | 'neutral'

export const TONE_SURFACE: Record<Tone, string> = {
  safe: 'bg-safe text-safe-foreground',
  warn: 'bg-warn text-warn-foreground',
  danger: 'bg-danger text-danger-foreground',
  neutral: 'bg-secondary text-secondary-foreground',
}

export const TONE_TEXT: Record<Tone, string> = {
  safe: 'text-safe',
  warn: 'text-warn',
  danger: 'text-danger',
  neutral: 'text-muted-foreground',
}

export const TONE_BORDER: Record<Tone, string> = {
  safe: 'border-safe',
  warn: 'border-warn',
  danger: 'border-danger',
  neutral: 'border-border',
}

export const VERDICT_TONE: Record<Verdict, Tone> = {
  authentic: 'safe',
  stripped: 'warn',
  tampered: 'danger',
  unprotected: 'neutral',
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  authentic: 'Authentic',
  stripped: 'Stamp stripped',
  tampered: 'Tampered',
  unprotected: 'Unprotected',
}

export const STATUS_LABEL: Record<DetectorStatus, string> = {
  waiting: 'Waiting for a face or voice',
  calibrating: 'Gathering evidence',
  monitoring: 'Monitoring: looks genuine',
  alert: 'Possible deepfake',
}

/** Risk is 0–100. Warn starts where the alert latch releases, danger where it fires. */
export function riskTone(risk: number): Tone {
  if (risk >= FUSION.alertOn) return 'danger'
  if (risk >= FUSION.alertOff) return 'warn'
  return 'safe'
}

/** Per-signal suspicion is 0–1. Weak evidence stays neutral so it never looks alarming. */
export function suspicionTone(suspicion: number, confidence: number): Tone {
  if (confidence < 0.3) return 'neutral'
  return riskTone(suspicion * 100)
}

export function formatDb(value: number): string {
  return Number.isFinite(value) ? `${value.toFixed(1)} dB` : '∞ dB'
}

export function formatPercent(fraction: number, digits = 0): string {
  return `${(fraction * 100).toFixed(digits)}%`
}

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
}

/** Maps any thrown value to a message that is safe to show the user. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof DOMException) {
    if (error.name === 'AbortError') return 'Cancelled.'
    if (error.name === 'NotAllowedError') return 'Permission was denied. Allow access in your browser settings and try again.'
    if (error.name === 'NotFoundError') return 'No matching camera or microphone was found.'
    if (error.name === 'NotReadableError') return 'The device is in use by another application.'
    if (error.name === 'EncodingError') return 'The file could not be decoded. It may be corrupted.'
  }
  return error instanceof Error && error.message ? error.message : fallback
}
