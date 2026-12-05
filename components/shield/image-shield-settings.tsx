'use client'

import { useId } from 'react'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { IMAGE_SHIELD } from '@/lib/config'

export interface ImageShieldSettingsValue {
  epsilon: number
  useModel: boolean
}

interface ImageShieldSettingsProps {
  value: ImageShieldSettingsValue
  onChange: (value: ImageShieldSettingsValue) => void
  disabled: boolean
}

/** Protection strength and the choice between the model-guided and model-free cloak. */
export function ImageShieldSettings({ value, onChange, disabled }: ImageShieldSettingsProps) {
  const sliderLabelId = useId()
  const switchId = useId()

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <span id={sliderLabelId} className="text-sm font-medium">
            Protection strength
          </span>
          <span className="font-mono text-sm tabular-nums" aria-hidden="true">
            ε = {value.epsilon}
          </span>
        </div>
        <Slider
          aria-labelledby={sliderLabelId}
          min={IMAGE_SHIELD.minEpsilon}
          max={IMAGE_SHIELD.maxEpsilon}
          step={1}
          value={[value.epsilon]}
          onValueChange={(next) => onChange({ ...value, epsilon: Array.isArray(next) ? next[0] : next })}
          disabled={disabled}
        />
        <p className="text-sm leading-relaxed text-muted-foreground">
          The largest change allowed to any colour channel, out of 255. Higher is harder for AI models to copy; 4 is invisible on
          almost every photo.
        </p>
      </div>

      <div className="flex items-start justify-between gap-4">
        <label htmlFor={switchId} className="flex flex-col gap-1">
          <span className="text-sm font-medium">Target an AI vision model</span>
          <span className="text-sm leading-relaxed text-muted-foreground">
            Optimises the cloak against an on-device image encoder so face-swap and image-to-image models lose track of the subject.
            Off uses a faster model-free cloak.
          </span>
        </label>
        <Switch
          id={switchId}
          checked={value.useModel}
          onCheckedChange={(useModel) => onChange({ ...value, useModel })}
          disabled={disabled}
        />
      </div>
    </>
  )
}
