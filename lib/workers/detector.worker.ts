/// <reference lib="webworker" />
import { DetectorSession } from '@/lib/detect/session'
import { SNAPSHOT_INTERVAL_MS, type DetectorRequest, type DetectorResponse } from './protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope
const session = new DetectorSession()
let timer: ReturnType<typeof setInterval> | null = null

function post(message: DetectorResponse) {
  scope.postMessage(message)
}

scope.onmessage = (event: MessageEvent<DetectorRequest>) => {
  try {
    session.handle(event.data)
    if (event.data.type === 'start' && timer === null) {
      timer = setInterval(() => {
        const snapshot = session.snapshot()
        if (snapshot) post({ type: 'snapshot', snapshot })
      }, SNAPSHOT_INTERVAL_MS)
    } else if (event.data.type === 'stop' && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : 'Detector worker failed' })
  }
}
