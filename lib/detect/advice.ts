import { FUSION } from '@/lib/config'
import type { DetectorSnapshot, Modality, SignalReading } from './types'

/** Who the user believes is on the other end. It decides which scam playbook to defend against. */
export type CallContext = 'family' | 'work' | 'stranger' | 'media'

export const CALL_CONTEXTS: readonly { id: CallContext; label: string; hint: string }[] = [
  { id: 'family', label: 'Family or friend', hint: 'Emergency and money-request scams' },
  { id: 'work', label: 'Boss or colleague', hint: 'Payment and credential fraud' },
  { id: 'stranger', label: 'Unknown caller', hint: 'Support, bank or police impostors' },
  { id: 'media', label: 'News or public video', hint: 'Viral fakes and disinformation' },
]

export type AdviceLevel = 'idle' | 'improve' | 'clear' | 'caution' | 'danger'

export interface CallAdvice {
  level: AdviceLevel
  headline: string
  /** Ordered, concrete actions. The first one is the most important. */
  steps: string[]
  /** Which evidence drove the decision, in plain language. */
  basis: string
}

/** Minimum per-signal suspicion × confidence that counts as a fired signal. */
const FIRED = 0.45

const CONTEXT_STEPS: Record<CallContext, { danger: string[]; caution: string[] }> = {
  family: {
    danger: [
      'Do not send money, gift cards or codes, however urgent the story sounds.',
      'Hang up and call them back on the number saved in your phone.',
      'Ask for your family safe word, or a memory only the real person knows.',
    ],
    caution: [
      'Ask a personal question only the real person could answer.',
      'Agree nothing about money until you have called them back on a saved number.',
    ],
  },
  work: {
    danger: [
      'Do not approve payments, change bank details or share passwords on this call.',
      'Confirm the request through a separate channel: a known phone number or your company chat.',
      'Report the call to your security or finance team.',
    ],
    caution: [
      'Ask them to confirm the request in writing from their usual work account.',
      'Follow the normal approval process even if they say it is urgent.',
    ],
  },
  stranger: {
    danger: [
      'End the call. Real banks, police and support desks never ask for codes or remote access.',
      'Call the organisation back using the number on its official website or your card.',
      'Do not install apps or read out one-time codes.',
    ],
    caution: [
      'Do not share personal details until you have verified who they are independently.',
      'Ask for a reference number, then call the official line yourself.',
    ],
  },
  media: {
    danger: [
      'Do not share or forward this video.',
      'Look for the same footage from the original source or a trusted news outlet.',
      'Run the original file through Verify to check for a provenance stamp.',
    ],
    caution: [
      'Wait for confirmation from a trusted outlet before sharing.',
      'Check whether the original publisher has posted the same clip.',
    ],
  },
}

const MODALITY_PHRASE: Record<Modality, string> = {
  video: 'the face',
  audio: 'the voice',
}

/** Signals with real weight behind them, strongest first. */
export function firedSignals(signals: readonly SignalReading[]): SignalReading[] {
  return signals
    .filter((s) => s.suspicion * s.confidence >= FIRED)
    .sort((a, b) => b.suspicion * b.confidence - a.suspicion * a.confidence)
}

function describeBasis(fired: SignalReading[]): string {
  if (fired.length === 0) return 'No single signal is strongly suspicious; the combined score is elevated.'
  const modalities = [...new Set(fired.map((s) => s.modality))].map((m) => MODALITY_PHRASE[m])
  const names = fired.slice(0, 3).map((s) => s.label.toLowerCase())
  return `Evidence from ${modalities.join(' and ')}: ${names.join(', ')}.`
}

function modalitySpecificStep(fired: SignalReading[]): string | null {
  const hasVideo = fired.some((s) => s.modality === 'video')
  const hasAudio = fired.some((s) => s.modality === 'audio')
  if (hasVideo && !hasAudio) return 'Ask them to turn their head side to side and pass a hand in front of their face; swaps often glitch.'
  if (hasAudio && !hasVideo) return 'The voice is the weak point. Ask them to switch on video, or to repeat an unusual phrase you choose.'
  return null
}

/**
 * Decides what the user should do right now, from the live detector state and
 * who they think they are talking to. Pure, so every branch is unit tested.
 */
export function adviseOnCall(snapshot: DetectorSnapshot | null, context: CallContext): CallAdvice {
  if (!snapshot || snapshot.status === 'waiting') {
    return {
      level: 'idle',
      headline: 'Waiting for a face or voice',
      steps: ['Make sure the other person’s face is on screen and their audio is shared.'],
      basis: 'No face or voice has been analysed yet.',
    }
  }

  const fired = firedSignals(snapshot.signals)
  const playbook = CONTEXT_STEPS[context]
  const extra = modalitySpecificStep(fired)

  if (snapshot.alert) {
    return {
      level: 'danger',
      headline: 'Treat this call as a likely deepfake',
      steps: extra ? [playbook.danger[0], extra, ...playbook.danger.slice(1)] : playbook.danger,
      basis: describeBasis(fired),
    }
  }

  if (snapshot.status === 'calibrating') {
    const steps: string[] = []
    if (!snapshot.faceVisible) steps.push('Ask them to face the camera in good light so the face can be tracked.')
    if (!snapshot.voiceActive) steps.push('Keep them talking; voice checks need a few seconds of speech.')
    if (steps.length === 0) steps.push('Keep the call going for a few more seconds while evidence builds.')
    return {
      level: 'improve',
      headline: 'Gathering evidence',
      steps,
      basis: `Evidence is at ${Math.round(snapshot.confidence * 100)}%; a verdict needs ${Math.round(FUSION.minConfidence * 100)}%.`,
    }
  }

  if (snapshot.risk >= FUSION.alertOff || fired.length > 0) {
    return {
      level: 'caution',
      headline: 'Some signs do not look right',
      steps: extra ? [extra, ...playbook.caution] : playbook.caution,
      basis: describeBasis(fired),
    }
  }

  return {
    level: 'clear',
    headline: 'No signs of a deepfake so far',
    steps: ['Stay alert: if they ask for money, codes or secrecy, verify through another channel anyway.'],
    basis: 'Face and voice signals are within the range of a real person.',
  }
}
