'use client'

import { Download, Square } from 'lucide-react'
import { useState } from 'react'
import { InlineMessage } from '@/components/inline-message'
import { Button } from '@/components/ui/button'
import type { CallContext } from '@/lib/detect/advice'
import { buildIncidentReport } from '@/lib/detect/report'
import type { SourceKind } from '@/lib/detect/types'
import { downloadBytes } from '@/lib/media/browser'
import { AttackSimulator } from './attack-simulator'
import { CallAdvisor } from './call-advisor'
import { DetectorStage } from './detector-stage'
import { RiskPanel } from './risk-panel'
import { SignalList } from './signal-list'
import { SourcePicker } from './source-picker'
import { SuspicionTimeline } from './suspicion-timeline'
import { useLiveDetector } from './use-live-detector'

const SOURCE_LABEL: Record<SourceKind, string> = {
  camera: 'Camera and microphone',
  tab: 'Shared tab or window',
  file: 'Video file',
}

export function LiveDetector() {
  const detector = useLiveDetector()
  const { phase, snapshot, source, sessionStartedAt } = detector
  const active = phase !== 'idle'
  const [callContext, setCallContext] = useState<CallContext>('family')

  const downloadReport = () => {
    if (!snapshot || !source || !sessionStartedAt) return
    const report = buildIncidentReport(snapshot, source, sessionStartedAt, callContext)
    const stamp = report.generatedAt.replace(/[:.]/g, '-')
    downloadBytes(JSON.stringify(report, null, 2), `aegis-incident-${stamp}.json`, 'application/json')
  }

  return (
    <div className="flex flex-col gap-6">
      {!active && <SourcePicker onStart={detector.start} />}

      {detector.error && <InlineMessage tone="error">{detector.error}</InlineMessage>}

      <div className={active ? 'grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]' : 'hidden'}>
        <div className="flex min-w-0 flex-col gap-3">
          <DetectorStage
            videoRef={detector.videoRef}
            frameRef={detector.frameRef}
            active={active}
            starting={phase === 'starting'}
            alert={snapshot?.alert ?? false}
            regions={snapshot?.regions ?? {}}
            simulatedFace={detector.simulateFace}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">
              Source: <span className="font-medium text-foreground">{source ? SOURCE_LABEL[source] : '…'}</span>
              {phase === 'running' && !detector.hasAudio && ' (no audio track, voice checks are off)'}
            </span>
            <Button variant="outline" className="min-h-11" onClick={detector.stop}>
              <Square aria-hidden="true" />
              Stop detector
            </Button>
          </div>
        </div>

        <aside aria-label="Detector status" className="flex flex-col gap-4">
          <RiskPanel snapshot={snapshot} phase={phase} alertLatencyMs={detector.alertLatencyMs} />
          <CallAdvisor snapshot={snapshot} context={callContext} onContextChange={setCallContext} />
          <AttackSimulator
            running={phase === 'running'}
            hasAudio={detector.hasAudio}
            source={source}
            simulateFace={detector.simulateFace}
            simulateVoice={detector.simulateVoice}
            onSimulateFace={detector.setSimulateFace}
            onSimulateVoice={detector.setSimulateVoice}
          />
        </aside>
      </div>

      {snapshot && (
        <>
          <SuspicionTimeline snapshot={snapshot} />
          <SignalList signals={snapshot.signals} />
          <div className="flex flex-col items-start gap-2 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <h2 className="font-semibold">Incident report</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                A JSON record of every suspicious stretch, its peak risk, the signals and face regions involved. Nothing is uploaded.
              </p>
            </div>
            <Button variant="outline" className="min-h-11 shrink-0" onClick={downloadReport} disabled={!sessionStartedAt}>
              <Download aria-hidden="true" />
              Download report
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
