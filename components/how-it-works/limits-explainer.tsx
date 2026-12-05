import { ExplainerSection, type ExplainerItem } from './explainer-section'

const ITEMS: ExplainerItem[] = [
  {
    title: 'On-device only',
    body: 'Models and WebAssembly are served from this site. Camera frames, audio samples and files never leave the tab, and a strict Content Security Policy blocks connections to any other origin.',
  },
  {
    title: 'Cloaks are not a guarantee',
    body: 'Cloaking raises the cost of cloning against the feature extractors it was tuned on. A determined attacker with a different model, or many unshielded photos of you, can still succeed.',
  },
  {
    title: 'Detection is evidence, not proof',
    body: 'Poor lighting, heavy compression, beards, glasses or a frozen network connection can raise the score on a real person. High-end, offline deepfakes may pass the checks. Use an alert as a reason to verify, not to accuse.',
  },
  {
    title: 'What to do on an alert',
    body: 'Stop before sharing money, codes or personal details. Ask the person to turn their head fully sideways or wave a hand across their face, which strains real-time swaps, or call them back on a number you already know.',
  },
]

export function LimitsExplainer() {
  return (
    <ExplainerSection
      id="limits"
      title="Privacy and honest limits"
      intro="Aegis is designed so it never needs your trust, and so it tells you what it cannot do."
      items={ITEMS}
    />
  )
}
