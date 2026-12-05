'use client'

import { useCallback } from 'react'
import { Download, Loader2, Mic, Music, RotateCcw, Square } from 'lucide-react'
import { FileDrop } from '@/components/file-drop'
import { InlineMessage } from '@/components/inline-message'
import { VerdictCard } from '@/components/provenance/verdict-card'
import { Stat, StatGrid } from '@/components/stat'
import { Button } from '@/components/ui/button'
import { useRecorder } from '@/hooks/use-recorder'
import { AUDIO_SHIELD, LIMITS } from '@/lib/config'
import { downloadBytes, safeBaseName } from '@/lib/media/browser'
import { ACCEPT_ATTR } from '@/lib/media/validate'
import { formatDb, formatPercent } from '@/lib/ui/presentation'
import { useAudioShield } from './use-audio-shield'

const RECORD_SECONDS = 30
const [FOCUS_LOW, FOCUS_HIGH] = AUDIO_SHIELD.focusBandHz

export function AudioShieldPanel() {
  const shield = useAudioShield()
  const { loadFile } = shield
  const onRecording = useCallback((blob: Blob) => loadFile(blob, 'Voice recording'), [loadFile])
  const recorder = useRecorder({ maxSeconds: RECORD_SECONDS, onComplete: onRecording })

  return (
    <div className="flex flex-col gap-6">
      {!shield.source ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FileDrop
            id="shield-audio"
            label="Choose a voice clip"
            hint={`WAV, MP3, M4A, OGG, FLAC or WebM, ${LIMITS.minAudioSeconds}–${LIMITS.maxAudioSeconds} seconds.`}
            accept={ACCEPT_ATTR.audio}
            icon={Music}
            onFile={(file) => loadFile(file, file.name)}
            disabled={shield.busy || recorder.recording}
          />
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-card p-6 text-center">
            <Mic className="size-6 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium">Record a voice note</span>
            <span className="text-sm text-muted-foreground">Up to {RECORD_SECONDS} seconds from your microphone.</span>
            {recorder.recording ? (
              <Button variant="destructive" onClick={recorder.stop} className="min-h-11">
                <Square aria-hidden="true" />
                Stop recording ({Math.floor(recorder.elapsed)} s)
              </Button>
            ) : (
              <Button variant="outline" onClick={recorder.start} disabled={shield.busy} className="min-h-11">
                <Mic aria-hidden="true" />
                Start recording
              </Button>
            )}
            <span className="sr-only" aria-live="polite">
              {recorder.recording ? 'Recording started' : ''}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{shield.source.name}</span>
              <span className="text-sm text-muted-foreground">
                {shield.source.durationSec.toFixed(1)} s at {shield.source.sampleRate / 1000} kHz
              </span>
            </div>
            <Button variant="outline" onClick={shield.reset} disabled={shield.busy}>
              <RotateCcw aria-hidden="true" />
              Choose another
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Original</span>
            <audio controls src={shield.source.url} className="w-full" aria-label="Original voice clip" />
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground">
            Aegis adds noise that hides under your voice (psychoacoustic masking), mostly in the {FOCUS_LOW / 1000}–
            {FOCUS_HIGH / 1000} kHz band where speaker identity lives. It then tunes that noise band by band to push your
            voice&apos;s speaker features (the MFCC statistics voice-cloning encoders learn from) away from the original, keeps
            the result at {AUDIO_SHIELD.targetSnrDb} dB SNR, hides an echo watermark and signs the file. Everything runs on your
            device.
          </p>

          <div className="flex flex-wrap items-center gap-4">
            <Button onClick={shield.run} disabled={shield.busy} className="min-h-11 w-fit">
              {shield.busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {shield.outcome ? 'Shield again' : 'Shield voice'}
            </Button>
            {shield.stage === 'shielding' && shield.progress && (
              <progress
                className="h-2 w-40 accent-primary"
                max={shield.progress.total}
                value={shield.progress.iteration}
                aria-label="Voice cloak optimisation progress"
              />
            )}
          </div>
          <span className="sr-only" aria-live="polite">
            {shield.stage === 'shielding'
              ? shield.progress
                ? `Optimising, step ${shield.progress.iteration} of ${shield.progress.total}`
                : 'Shielding voice clip…'
              : ''}
          </span>
        </div>
      )}

      {(shield.error ?? recorder.error) && <InlineMessage tone="error">{shield.error ?? recorder.error}</InlineMessage>}

      {shield.outcome && shield.source && (
        <section aria-labelledby="audio-result-heading" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="audio-result-heading" className="text-xl font-semibold">
              Protected voice
            </h2>
            <Button
              className="min-h-11"
              onClick={() => downloadBytes(shield.outcome!.result.file, `${safeBaseName(shield.source!.name)}-aegis.wav`, 'audio/wav')}
            >
              <Download aria-hidden="true" />
              Download protected WAV
            </Button>
          </div>
          <audio controls src={shield.outcome.url} className="w-full" aria-label="Protected voice clip" />

          <StatGrid className="lg:grid-cols-4">
            <Stat
              label="Speaker-feature similarity"
              value={shield.outcome.result.speaker.similarity.toFixed(3)}
              hint={`Plain masked noise would leave ${shield.outcome.result.speaker.baselineSimilarity.toFixed(3)}. 1.000 = identical voice features; lower is better.`}
              tone={shield.outcome.result.speaker.similarity < shield.outcome.result.speaker.baselineSimilarity ? 'safe' : 'warn'}
            />
            <Stat
              label="Signal-to-noise"
              value={formatDb(shield.outcome.result.quality.snrDb)}
              hint={`${AUDIO_SHIELD.targetSnrDb} dB or more sounds unchanged to listeners.`}
              tone={shield.outcome.result.quality.snrDb >= AUDIO_SHIELD.targetSnrDb ? 'safe' : 'warn'}
            />
            <Stat
              label="Energy in cloning band"
              value={formatPercent(shield.outcome.result.quality.focusBandShare)}
              hint={`Share of the protective layer placed in ${FOCUS_LOW / 1000}–${FOCUS_HIGH / 1000} kHz.`}
            />
            <Stat label="Watermark ID" value={shield.outcome.result.manifest.watermarkId} hint="Echo-hidden, repeats every 8 s." />
          </StatGrid>

          <VerdictCard
            result={shield.outcome.selfCheck.result}
            signerFingerprint={shield.outcome.selfCheck.signerFingerprint}
            headingLevel="h3"
            title="Self-check of the downloaded file"
          />
        </section>
      )}
    </div>
  )
}
