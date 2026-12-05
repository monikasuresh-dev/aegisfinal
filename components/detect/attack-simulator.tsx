'use client'

import { useId } from 'react'
import { FlaskConical } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import type { SourceKind } from '@/lib/detect/types'

interface AttackSimulatorProps {
  running: boolean
  hasAudio: boolean
  source: SourceKind | null
  simulateFace: boolean
  simulateVoice: boolean
  onSimulateFace: (on: boolean) => void
  onSimulateVoice: (on: boolean) => void
}

/** Lets anyone reproduce a face-swap and voice-clone attack without real deepfake tools. */
export function AttackSimulator({
  running,
  hasAudio,
  source,
  simulateFace,
  simulateVoice,
  onSimulateFace,
  onSimulateVoice,
}: AttackSimulatorProps) {
  const faceId = useId()
  const voiceId = useId()

  return (
    <section aria-labelledby="simulator-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-1">
        <h2 id="simulator-heading" className="flex items-center gap-2 font-semibold">
          <FlaskConical className="size-4 text-primary" aria-hidden="true" />
          Attack simulator
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Inject the artefacts of a cheap live deepfake to see the detector react.
        </p>
      </div>

      <div className="flex items-start justify-between gap-4">
        <label htmlFor={faceId} className="flex flex-col gap-1">
          <span className="text-sm font-medium">Face swap</span>
          <span className="text-xs leading-relaxed text-muted-foreground">
            Pastes a frozen, re-tinted face with a soft edge over the live one.
          </span>
        </label>
        <Switch id={faceId} checked={simulateFace} onCheckedChange={onSimulateFace} disabled={!running} />
      </div>

      <div className="flex items-start justify-between gap-4">
        <label htmlFor={voiceId} className="flex flex-col gap-1">
          <span className="text-sm font-medium">Cloned voice</span>
          <span className="text-xs leading-relaxed text-muted-foreground">
            {hasAudio
              ? source === 'tab'
                ? 'Mixes in a vocoder-style voice. Call audio is band-limited, so expect a weaker voice score.'
                : 'Mixes in a vocoder-style voice: steady pitch, flat loudness, nothing above 7 kHz.'
              : 'Needs an audio track. Start the camera with a microphone or share tab audio.'}
          </span>
        </label>
        <Switch id={voiceId} checked={simulateVoice} onCheckedChange={onSimulateVoice} disabled={!running || !hasAudio} />
      </div>
    </section>
  )
}
