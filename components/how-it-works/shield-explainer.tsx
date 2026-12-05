import { AUDIO_SHIELD, AUDIO_WATERMARK, IMAGE_SHIELD, IMAGE_WATERMARK } from '@/lib/config'
import { ExplainerSection, type ExplainerItem } from './explainer-section'

const ITEMS: ExplainerItem[] = [
  {
    title: 'Image and video cloak',
    body: (
      <>
        A black-box attack ({IMAGE_SHIELD.iterations} SPSA steps) pushes the image&apos;s embedding away from the original until
        cosine similarity drops toward {IMAGE_SHIELD.targetCosine}, while every pixel stays within ±{IMAGE_SHIELD.defaultEpsilon}/255
        (adjustable {IMAGE_SHIELD.minEpsilon}–{IMAGE_SHIELD.maxEpsilon}) and quality stays above {IMAGE_SHIELD.minPsnr} dB PSNR.
        Video frames are cloaked the same way.
      </>
    ),
  },
  {
    title: 'Voice cloak',
    body: (
      <>
        Noise is shaped under the psychoacoustic masking curve ({AUDIO_SHIELD.maskingOffsetDb} dB offset) and concentrated in the{' '}
        {AUDIO_SHIELD.focusBandHz[0] / 1000}–{AUDIO_SHIELD.focusBandHz[1] / 1000} kHz band that speaker encoders rely on, at about{' '}
        {AUDIO_SHIELD.targetSnrDb} dB signal-to-noise. You hear your voice; a cloning model hears a blur.
      </>
    ),
  },
  {
    title: 'Image watermark',
    body: (
      <>
        A {IMAGE_WATERMARK.payloadBits}-bit ID, repeated {IMAGE_WATERMARK.repetition} times, is embedded in mid-frequency DCT
        coefficients of each 8×8 block. Those coefficients survive JPEG compression and resizing, so the mark outlives a re-upload
        that strips the signed stamp.
      </>
    ),
  },
  {
    title: 'Audio watermark',
    body: (
      <>
        A {AUDIO_WATERMARK.payloadBits}-bit ID is hidden as faint echoes, one bit per {AUDIO_WATERMARK.segmentSeconds * 1000} ms
        segment, with smooth {AUDIO_WATERMARK.transitionSeconds * 1000} ms transitions. Cepstral analysis recovers it after
        re-encoding.
      </>
    ),
  },
  {
    title: 'Signed stamp',
    body: 'A manifest with the file’s SHA-256 hash, the watermark ID and the time is signed with an ECDSA P-256 key generated on your device as non-extractable. Anyone can check the signature with your public key.',
  },
  {
    title: 'Verify verdicts',
    body: 'Authentic: stamp and content match. Stripped: the watermark survived but the stamp was removed. Tampered: the content changed after signing. Unprotected: nothing found, which proves nothing either way.',
  },
]

export function ShieldExplainer() {
  return (
    <ExplainerSection
      id="shield"
      title="Shield: before you post"
      intro="Three layers, each covering a different failure. The cloak makes your media poor training data, the watermark survives re-sharing and the signature proves the file is yours and unedited."
      items={ITEMS}
    />
  )
}
