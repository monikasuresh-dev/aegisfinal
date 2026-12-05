import { analyzeAudioFrame } from './audio-features'
import { DetectorEngine } from './engine'
import type { DetectorOptions, DetectorSnapshot, VideoFeatures } from './types'
import type { DetectorRequest } from '@/lib/workers/protocol'

/**
 * Message-driven wrapper around the engine. The worker and the main-thread
 * fallback both use it, so they behave identically.
 */
export class DetectorSession {
  private engine: DetectorEngine | null = null
  private latest = 0

  handle(message: DetectorRequest) {
    switch (message.type) {
      case 'start':
        this.start(message.options)
        break
      case 'video':
        this.pushVideo(message.features)
        break
      case 'audio':
        this.pushAudio(message.t, message.samples, message.sampleRate)
        break
      case 'stop':
        this.engine = null
        break
    }
  }

  start(options: DetectorOptions) {
    this.engine = new DetectorEngine(options)
    this.latest = 0
  }

  pushVideo(features: VideoFeatures) {
    this.engine?.pushVideo(features)
    this.latest = Math.max(this.latest, features.t)
  }

  pushAudio(t: number, samples: Float32Array, sampleRate: number) {
    this.engine?.pushAudio(analyzeAudioFrame(samples, sampleRate, t))
    this.latest = Math.max(this.latest, t)
  }

  /** Null until the session has been started and has received data. */
  snapshot(): DetectorSnapshot | null {
    return this.engine && this.latest > 0 ? this.engine.evaluate(this.latest) : null
  }
}
