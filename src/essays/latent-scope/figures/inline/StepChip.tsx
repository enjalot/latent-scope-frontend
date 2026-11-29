import { Glyph } from '../../../runtime/diagram/glyphs'
import { ensureLsGlyphs } from '../kit/glyphs'
import { step } from '../kit/steps'
import '../kit/kit.css'

ensureLsGlyphs()

type Props = { id?: string; label?: string; bare?: string | boolean }

// A Latent Scope pipeline step named in prose, carrying the same icon and
// colour as the recipe diagrams: `:inline-viz{kind=step id=umap}`.
// `bare=true` shows the icon alone (for figure titles).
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
