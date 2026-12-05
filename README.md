# Aegis — Deepfake Shield & Live Fake-Media Detector

A dual-defence web app that **protects your real photos, videos and voice before you post them** and **detects swapped faces and cloned voices live during a video call**. Everything runs in your browser: no account, no uploads, no server-side processing.

## Chosen vertical

**Trust & safety / personal cybersecurity: deepfake defence for individuals.**

A scammer needs only a 10-second voice note or a few public photos to build a convincing fake. They use it to cheat families, pose as a boss on a video call or spread false news. Checking a video after it has gone viral is too late, so Aegis defends at both ends:

| Moment | Page | What the user gets |
| --- | --- | --- |
| Before posting | **Shield Studio** `/shield` | Photo and voice files that look and sound unchanged but carry an invisible cloak against cloning models, a robust hidden watermark and a tamper-evident signed stamp. Videos get a signed stamp over their exact bytes. |
| During a call | **Live Detector** `/detect` | Watches your camera, a shared Meet/Zoom/Teams tab or a video file. Within a second of a swap it raises an alert that highlights the suspicious seconds on a timeline and the face regions on the video. |
| Afterwards | **Verify** `/verify` | Checks any file and returns `authentic`, `tampered`, `stripped` (the stamp was removed but the watermark survived) or `unprotected`. |
| Explainer | **How it works** `/how-it-works` | Plain-language description of each protection, quoting the live thresholds from `lib/config.ts`. |

## Problem statement coverage

Each requirement from the brief, where it is implemented and how it is proven:

| Requirement from the brief | Implementation | Evidence |
| --- | --- | --- |
| Protect photos before sharing, looking normal to humans | `lib/shield/image-cloak.ts` (adversarial cloak targeting the face embedder, PSNR/SSIM-bounded) | `tests/shield.test.ts` quality bounds |
| Protect voice clips, sounding normal | `lib/shield/audio-cloak.ts` + `voice-cloak.worker.ts` (speaker-feature cloak under a psychoacoustic mask) | `tests/shield.test.ts` |
| AI copies come out broken | Cloak pushes the face/speaker embedding away from the original | embedding-distance assertions in `tests/shield.test.ts` |
| Tamper-proof stamp | `lib/provenance/manifest.ts`, `lib/crypto/sign.ts` (ECDSA P-256 over the SHA-256 of the content) + robust watermark | `tests/provenance.test.ts`, `tests/pipeline.test.ts` (single-pixel/byte tamper) |
| Protect videos too | `use-video-shield.ts` signed stamp over the exact bytes | `tests/pipeline.test.ts` |
| Live detection during a video call | `/detect`: camera, a shared Meet/Zoom/Teams tab, or a file (`lib/detect/media-source.ts`) | manual + `tests/detect.test.ts` |
| Spot swapped faces | blink, rPPG pulse, face-texture signals (`lib/detect/signals/*`) | `tests/detect.test.ts` |
| Spot cloned voices | voice + lip-sync signals | `tests/detect.test.ts` |
| Clear alert within a second | hysteresis fusion (`lib/detect/fusion.ts`), latency hook | `tests/alert-latency.test.tsx` (< 1000 ms) |
| Highlight the exact suspicious seconds | `lib/detect/timeline.ts` → `suspicion-timeline.tsx` | timeline merge tests |
| Highlight the face regions | per-region scores drawn on `detector-stage.tsx` | region tracking in the timeline test (`tests/detect.test.ts`) |
| Smart assistant with context-based decisions | `lib/detect/advice.ts` call advisor (who is calling × what they ask × risk) | `tests/advice.test.ts` |
| Checking after the fact is too late, but still possible | `/verify` decision table | `tests/provenance.test.ts` |

## Approach and logic

The two scenarios in the problem statement map to two pipelines that share one provenance format.

### 1. Shield Studio: making copies useless and originals provable

1. **Validate.** Before anything is decoded, a file is checked by its magic bytes (the declared MIME type is not trusted), its size, its dimensions and its duration (`lib/media/validate.ts`).
2. **Cloak** (`lib/shield`)
   - *Photo:* an SPSA (simultaneous-perturbation) adversarial attack runs against an on-device MediaPipe image embedder. It pushes the face region's embedding away from the original. A per-pixel just-noticeable-difference mask bounds every channel change to ε ≤ 4/255 (adjustable), so people see no difference (PSNR > 38 dB, SSIM ≈ 0.99). The UI reports PSNR, SSIM and the face-identity shift. A faster model-free cloak is available as a fallback.
   - *Voice:* noise shaped by a psychoacoustic mask is optimised to move speaker-embedding features, while staying under the masking threshold and above an SNR floor.
   - *Video:* re-encoding video in a browser would lower its quality, so Aegis does not change the file. It signs the exact bytes and issues a `.aegis.json` sidecar stamp. To stop face-swaps of a person, users shield the profile photos that swappers train on.
3. **Watermark.** A spread-spectrum DCT watermark goes into images and an echo-hiding watermark goes into audio. Each carries a 64-bit ID and survives JPEG compression, resizing and added noise (see the tests).
4. **Sign** (`lib/crypto`, `lib/provenance`). Aegis builds a manifest containing the SHA-256 of the decoded pixels, samples or video bytes, the watermark ID, the cloak settings and the media facts. The manifest is signed with an **ECDSA P-256 key that is generated non-extractable and stored in IndexedDB**. Only the public key is exported. For photos the stamp is embedded in a PNG `iTXt` chunk, for voice in a WAV `LIST/ICMT` chunk, and for video it is written to a sidecar file.

### 2. Live Detector: evidence fusion with honest confidence

Frames are sampled at a fixed rate and analysed in a Web Worker (`lib/workers`), so the UI stays responsive. MediaPipe Face Landmarker finds 478 landmarks. Seven independent signals (`lib/detect/signals`) each return a **score and a confidence**:

| Signal | What a fake gets wrong |
| --- | --- |
| Skin pulse (rPPG) | Swapped faces lack a consistent heart-rate colour pulse |
| Blink rate | Too few, too many or mechanically regular blinks |
| Face-edge blending | Blur and seams along the jaw and hairline |
| Skin-tone consistency | The face does not match the neck and forehead |
| Lip–voice sync | Mouth movement out of step with the audio energy |
| Voice micro-variation | Cloned voices have unnaturally low jitter and shimmer |
| Voice bandwidth | Vocoder artefacts (skipped automatically for band-limited call audio) |

**Fusion** (`lib/detect/fusion.ts`) weights video at 60% and audio at 40%, with each signal scaled by its confidence, so a signal that is still warming up or that cannot see the face barely moves the score. **Hysteresis** turns the alert on after the score stays above 70 for 300 ms and off only after it stays below 50 for 1.5 s. This gives an alert in under a second without flicker. A **timeline** merges flagged spans into exact time ranges, and the face regions behind the strongest evidence (jawline, cheeks, mouth) are outlined on the video. A built-in **attack simulator** applies a face-swap-style blend and a voice-clone filter to your own camera feed, so anyone can see the detector fire without a real scammer.

### Call advisor: context-aware decisions, not just a score

A risk number alone does not tell a frightened parent or a finance clerk what to do. `lib/detect/advice.ts` is a pure decision function: `adviseOnCall(snapshot, context)`. It combines the live detector state with **who the caller claims to be**: family or friend, boss or colleague, unknown caller, or a news or public video.

| Detector state | What the advisor decides |
| --- | --- |
| Waiting / calibrating | Coaches the user to get better evidence ("ask them to face the camera", "keep them talking") and shows how much evidence is still missing. |
| Clear | Reassures, but reminds the user to verify any request for money, codes or secrecy. |
| Caution (hysteresis band, or a single strong signal) | Gives soft verification steps for that context. |
| Alert | Gives the scam playbook for that context first (for example "do not send money" for family, or "do not approve payments" for work). It then adds a **modality-specific challenge**: a head turn or hand wave when only face evidence fired, or a request to switch on video or repeat a phrase when only voice evidence fired. |

Every decision says which evidence drove it. The chosen context and the recommended actions are written into the downloadable incident report.

### 3. Verify: a single decision table

`lib/provenance/verdict.ts` combines three checks: signature valid, content hash matches, watermark recovered. Every combination maps to one explicit verdict with plain-language reasons. For example, a watermark without a stamp means the file was re-saved or stripped, and a valid signature with a wrong hash means the content was edited.

## How the solution works (architecture)

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js App Router pages: landing, shield, detect, verify, how-it-works. |
| `components/` | UI, split by feature (`shield`, `detect`, `verify`, `provenance`, `site`), plus `use*` hooks that own the state. |
| `lib/config.ts` | Every threshold, limit and weight in one typed place. |
| `lib/crypto` | Key generation and storage, SHA-256, ECDSA sign and verify. |
| `lib/media` | Magic-byte validation, PNG chunk and WAV readers/writers, pixel helpers. |
| `lib/shield`, `lib/dsp` | Cloaks and watermarks for images and audio. |
| `lib/pipeline` | Shield and verify orchestration for photo, voice and video. Pure functions with injected decoders and encoders, so they can be unit tested. |
| `lib/provenance` | Manifest schema, serialisation and the verdict table. |
| `lib/detect` | Landmarks, signals, fusion, hysteresis, timeline, context-aware call advisor, report, attack simulator. |
| `lib/security/csp.ts`, `proxy.ts` | Per-request nonce Content Security Policy. |
| `tests/` | Vitest suites. |

### Code quality
- Strict TypeScript and ESLint with zero warnings. Domain logic in `lib/` is framework-free and has no React imports.
- Side effects such as decoders, encoders, key stores and random sources are passed in as parameters, so every pipeline runs headless in tests.
- Long operations accept an `AbortSignal`, and every pipeline can be cancelled.

### Security
- **No data leaves the device.** `connect-src 'self'`, and there are no analytics or third-party scripts. MediaPipe WASM and models are self-hosted under `public/`.
- A strict CSP with a per-request nonce and `strict-dynamic`, plus `X-Content-Type-Options`, `Referrer-Policy`, HSTS, `X-Frame-Options: DENY` and a `Permissions-Policy` that allows camera, microphone and display capture only on this origin.
- Uploads are validated by magic bytes, size, dimensions and duration before decoding. Manifests are parsed against a schema, and malformed stamps are rejected rather than trusted.
- Signing keys are non-extractable WebCrypto keys, and signatures are verified against the public key embedded in the stamp.

### Efficiency
- Heavy analysis runs in a Web Worker. Frames are downscaled before analysis, and rolling buffers have a fixed size, so memory stays flat on long calls.
- SPSA needs only two model evaluations per step, whatever the image size, and the perturbation is computed at embedder resolution and then upsampled.
- Models load lazily, only on the page that needs them. Pages are statically rendered where possible.

### Testing
`pnpm test` runs **100 Vitest tests in 10 suites**, and GitHub Actions runs `pnpm check` on every push and pull request. They cover crypto, media validation, both watermarks (including survival after the cloak, JPEG, resizing and noise), the cloaks' quality bounds, every verdict, the photo, voice and video shield/verify pipelines (including single-pixel and single-byte tampering), each detection signal, fusion, hysteresis, alert latency under one second, timeline merging and the attack simulator.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm check      # typecheck + lint + tests
```

Requires Node 20+. Camera, microphone and tab capture need a secure context (HTTPS or `localhost`).

### Accessibility
- Semantic landmarks, a skip link and one `h1` per page with a correct heading order.
- Every control is keyboard operable and has a visible focus ring. Tabs, switches and sliders use accessible primitives.
- Live alerts are announced through an `aria-live` region and never rely on colour alone (an icon, text and a score are always shown).
- Colours meet WCAG AA contrast, and animation respects `prefers-reduced-motion`.

## Assumptions

1. **Browser-only by design.** The threat model treats a server that receives your face as a risk in itself, so all processing is local. Signing identity is per device, and clearing site data creates a new key.
2. **The cloak raises the cost of cloning but is not a guarantee.** It is tuned against an on-device embedder as a stand-in for the encoders that face-swap and voice-clone models use. Different or future models may be affected less.
3. **Videos are signed, not cloaked.** Re-encoding video in the browser is slow and lowers quality. Face-swap models are mostly trained on still photos, which Aegis does cloak.
4. **Detection is evidence, not proof.** Poor lighting, heavy compression or a frozen connection can raise the score on a real person, and high-end offline fakes may pass. The UI says this and advises checking through another channel before sharing money, codes or personal details.
5. **The user knows who the caller claims to be.** The advisor asks for it in one click instead of guessing, and it defaults to "family or friend", the most common voice-clone scam.
6. **Call coverage works through tab sharing.** Aegis analyses a shared browser tab with its audio rather than integrating with each meeting platform's API.
7. **The stamp is a provenance format of its own, inspired by C2PA.** It is not a full C2PA implementation.
