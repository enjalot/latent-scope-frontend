import { Glyph } from '../../../runtime/diagram/glyphs'
import { ensureMapGlyphs } from '../kit/glyphs'
import { step } from '../kit/steps'
import '../kit/kit.css'

ensureMapGlyphs()

type Props = { id?: string; label?: string; bare?: string | boolean }

// A recipe step named in the prose, with the icon it has in the recipe
// diagram: `:inline-viz{kind=step id=ladder}`. `label="..."` overrides the
// name; `bare=true` shows the icon alone (for a figure title).
export default function StepChip({ id, label, bare }: Props) {
  const s = id ? step(id) : undefined
  if (!s) return <span className="kit-chip">{label ?? id ?? '?step'}</span>
  const isBare = bare === true || bare === 'true'
  return (
    <span className="kit-chip" data-bare={isBare} title={isBare ? s.label : s.detail}>
      <Glyph name={s.icon} size={isBare ? 18 : 16} tone={s.tone} title={isBare ? s.label : undefined} />
      {!isBare && <span>{label ?? s.label}</span>}
    </span>
  )
}
