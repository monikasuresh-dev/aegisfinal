import { DETECTOR } from '@/lib/config'
import { validateMediaFile } from '@/lib/media/validate'
import { openCamera, openScreenShare, stopStream } from './capture'
import type { SourceKind } from './types'

/** What was attached to the video element, so it can be released exactly. */
export interface AttachedSource {
  stream: MediaStream | null
  fileUrl: string | null
}

export async function attachSource(video: HTMLVideoElement, kind: SourceKind, file?: File): Promise<AttachedSource> {
  if (kind === 'file') {
    if (!file) throw new Error('Choose a video file first.')
    const validation = await validateMediaFile(file, 'video')
    if (!validation.ok) throw new Error(validation.error)
    const fileUrl = URL.createObjectURL(file)
    video.srcObject = null
    video.src = fileUrl
    video.loop = true
    video.muted = false
    return { stream: null, fileUrl }
  }
  const stream = kind === 'camera' ? await openCamera() : await openScreenShare()
  video.srcObject = stream
  video.muted = true
  return { stream, fileUrl: null }
}

export function detachSource(video: HTMLVideoElement, source: AttachedSource | null) {
  video.pause()
  video.srcObject = null
  video.removeAttribute('src')
  video.load()
  stopStream(source?.stream ?? null)
  if (source?.fileUrl) URL.revokeObjectURL(source.fileUrl)
}

/**
 * Autoplay policy can block unmuted file playback. Falling back to muted keeps
 * the face analysis running instead of failing with a misleading permission error.
 */
export async function playVideo(video: HTMLVideoElement, kind: SourceKind) {
  try {
    await video.play()
  } catch (err) {
    const blocked = err instanceof DOMException && err.name === 'NotAllowedError'
    if (kind !== 'file' || video.muted || !blocked) throw err
    video.muted = true
    await video.play()
  }
}

export interface AudioTap {
  context: AudioContext
  analyser: AnalyserNode
  release(): void
}

interface ElementInput {
  context: AudioContext
  input: MediaElementAudioSourceNode
}

// A media element can be connected to Web Audio only once in its lifetime, so
// its source node is kept and re-wired for every file session on that element.
const elementInputs = new WeakMap<HTMLMediaElement, ElementInput>()

function elementInput(video: HTMLVideoElement): ElementInput {
  let entry = elementInputs.get(video)
  if (!entry) {
    const context = new AudioContext()
    entry = { context, input: context.createMediaElementSource(video) }
    elementInputs.set(video, entry)
  }
  return entry
}

function createAnalyser(context: AudioContext): AnalyserNode {
  const analyser = context.createAnalyser()
  analyser.fftSize = DETECTOR.analyserFftSize
  return analyser
}

/** Taps the source's audio for analysis. Returns null when the source has no audio track. */
export function createAudioTap(video: HTMLVideoElement, kind: SourceKind, stream: MediaStream | null): AudioTap | null {
  if (kind === 'file') {
    const { context, input } = elementInput(video)
    const analyser = createAnalyser(context)
    input.connect(analyser)
    analyser.connect(context.destination)
    // resume() stays pending until the page has a user gesture; video analysis must not wait on it.
    void context.resume().catch(() => undefined)
    return {
      context,
      analyser,
      release() {
        input.disconnect()
        analyser.disconnect()
      },
    }
  }

  if (!stream || stream.getAudioTracks().length === 0) return null
  const context = new AudioContext()
  const analyser = createAnalyser(context)
  context.createMediaStreamSource(stream).connect(analyser)
  void context.resume().catch(() => undefined)
  return {
    context,
    analyser,
    release() {
      void context.close()
    },
  }
}

/** Loops synthetic samples into the analyser only, so the user does not hear them. */
export function playLoopedSamples(tap: AudioTap, samples: Float32Array): AudioBufferSourceNode {
  const { context, analyser } = tap
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.getChannelData(0).set(samples)
  const node = context.createBufferSource()
  node.buffer = buffer
  node.loop = true
  node.connect(analyser)
  node.start()
  return node
}
