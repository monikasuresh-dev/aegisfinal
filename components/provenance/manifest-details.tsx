import type { Manifest } from '@/lib/provenance/manifest'

interface ManifestDetailsProps {
  manifest: Manifest
  signerFingerprint: string | null
}

const CLOAK_LABEL: Record<Manifest['cloak']['method'], string> = {
  'face-targeted-spsa': 'Face-targeted image cloak',
  'jnd-spsa-embedding': 'Perceptual image cloak',
  'speaker-spsa-masked-noise': 'Speaker-targeted voice cloak',
  'psychoacoustic-band-noise': 'Psychoacoustic voice cloak',
  'signature-only': 'Signed only (file left untouched)',
}

function mediaSummary({ kind, media }: Manifest): string {
  if (kind === 'image' && media.width && media.height) return `${media.width} × ${media.height} px`
  if (kind === 'audio' && media.sampleRate) return `${media.durationSec ?? '?'} s at ${media.sampleRate / 1000} kHz`
  if (kind === 'video') {
    const size = media.bytes ? `${(media.bytes / 1024 / 1024).toFixed(1)} MB` : 'video'
    return media.width && media.height ? `${media.width} × ${media.height} px, ${size}` : size
  }
  return kind
}

/** Collapsible view of the signed provenance stamp. Values are rendered as text, never as HTML. */
export function ManifestDetails({ manifest, signerFingerprint }: ManifestDetailsProps) {
  const rows: [string, string][] = [
    ['Stamp ID', manifest.id],
    ['Created', new Date(manifest.createdAt).toLocaleString()],
    ['Tool', manifest.tool],
    ['Media', mediaSummary(manifest)],
    ['Protection', `${CLOAK_LABEL[manifest.cloak.method]}${manifest.cloak.epsilon ? `, ε = ${manifest.cloak.epsilon}` : ''}`],
    ['Content fingerprint (SHA-256)', manifest.contentHash],
    ['Watermark ID', manifest.watermarkId],
    ['Signer key fingerprint', signerFingerprint ?? 'Computing…'],
  ]

  return (
    <details className="group rounded-lg border bg-card">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">
        Signed provenance stamp
        <span className="ml-auto text-xs text-muted-foreground group-open:hidden">Show details</span>
        <span className="ml-auto hidden text-xs text-muted-foreground group-open:inline">Hide details</span>
      </summary>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-3 border-t px-4 py-4 text-sm md:grid-cols-[max-content_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-mono text-xs leading-relaxed break-all">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
