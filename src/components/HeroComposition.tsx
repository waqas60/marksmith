import { useState } from 'react';
import { Check, AlertCircle, HelpCircle, Sparkles } from 'lucide-react';

type PreviewKey = 'derivation' | 'unit_gap' | 'assumption';

const PREVIEW_DETAILS: Record<
  PreviewKey,
  {
    badge: string;
    badgeTone: string;
    criterion: string;
    note: string;
    source: string;
  }
> = {
  derivation: {
    badge: 'Verified check',
    badgeTone: 'text-green bg-green/10 border-green/30',
    criterion: 'Method & Algebraic Step',
    note: 'Energy balance equation and differential substitution preserve dimensional consistency across both sides.',
    source: 'Deterministic & law alignment',
  },
  unit_gap: {
    badge: 'Inline correction',
    badgeTone: 'text-red bg-red/10 border-red/30',
    criterion: 'Units & Boundary Evaluation',
    note: 'Damping coefficient sign inverted during Laplace shift, and final transient time lacks explicit SI units (s).',
    source: 'First-error marker',
  },
  assumption: {
    badge: 'AI suggestion · review',
    badgeTone: 'text-[#8B651D] bg-amber/14 border-amber/40',
    criterion: 'Graduate Methodological Rigor',
    note: 'State the small-signal linearization assumption explicitly and note sensitivity if load resistance drifts.',
    source: 'Proposed rubric criterion',
  },
};

/**
 * Original Academic Marking Studio composition for the asymmetric hero.
 * Built from real interactive UI elements — visually distinct from Aloud.
 */
export function HeroComposition() {
  const [selected, setSelected] = useState<PreviewKey>('unit_gap');
  const active = PREVIEW_DETAILS[selected];

  return (
    <div className="relative min-w-0 w-full">
      {/* Studio window header bar */}
      <div className="studio-sheet overflow-hidden min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border bg-paper/70 text-[0.76rem]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="mono font-medium text-ink shrink-0">UI PREVIEW</span>
            <span className="text-border shrink-0">|</span>
            <span className="text-olive truncate">
              Undergraduate · Electrical Engineering · Derivation
            </span>
          </div>
          <span className="mono text-[0.7rem] uppercase tracking-[0.08em] text-olive shrink-0">
            Page 1 of 2
          </span>
        </div>

        {/* Two-pane studio composition */}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.85fr)] divide-y sm:divide-y-0 sm:divide-x divide-border">
          {/* Captured answer excerpt */}
          <div className="p-4 sm:p-6 space-y-4 bg-surface min-w-0">
            <div className="space-y-1">
              <p className="mono text-[0.7rem] uppercase tracking-[0.1em] text-olive">
                Question excerpt
              </p>
              <p className="editorial text-[1.06rem] text-ink leading-snug">
                Derive the step-response damping condition for a series RLC network and evaluate settling behavior.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSelected('derivation')}
                className={`w-full text-left py-2 pr-2 rounded-r ms-mark-line ms-mark-correct cursor-pointer transition-all ${
                  selected === 'derivation' ? 'ring-1 ring-ink/30' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="mono text-[0.83rem] text-ink leading-relaxed">
                    L·(d²i/dt²) + R·(di/dt) + i/C = 0
                  </span>
                  <Check className="w-3.5 h-3.5 text-green shrink-0 mt-1" />
                </div>
                <span className="hand text-[1.08rem] text-green block mt-0.5">
                  governing KVL homogeneous form
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelected('unit_gap')}
                className={`w-full text-left py-2 pr-2 rounded-r ms-mark-line ms-mark-incorrect cursor-pointer transition-all ${
                  selected === 'unit_gap' ? 'ring-1 ring-ink/30' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="mono text-[0.83rem] text-ink leading-relaxed">
                    α = <span className="ms-underline-red">-R/(2L)</span>, settling ≈ 4.6
                  </span>
                  <AlertCircle className="w-3.5 h-3.5 text-red shrink-0 mt-1" />
                </div>
                <span className="hand text-[1.08rem] text-red block mt-0.5">
                  sign flipped + missing unit (s)
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelected('assumption')}
                className={`w-full text-left py-2 pr-2 rounded-r ms-mark-line ms-mark-uncertain cursor-pointer transition-all ${
                  selected === 'assumption' ? 'ring-1 ring-ink/30' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[0.84rem] text-ink/90 leading-snug">
                    “Therefore the circuit settles safely under all operating loads.”
                  </span>
                  <HelpCircle className="w-3.5 h-3.5 text-[#9A7120] shrink-0 mt-0.5" />
                </div>
                <span className="hand text-[1.08rem] text-[#8B651D] block mt-0.5">
                  overclaimed — state linearity assumption
                </span>
              </button>
            </div>
          </div>

          {/* Contextual margin summary */}
          <div className="p-4 sm:p-5 bg-paper/55 flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="mono text-[0.68rem] uppercase tracking-[0.09em] text-olive">
                  Selected finding
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[0.69rem] font-semibold border ${active.badgeTone}`}
                >
                  {selected === 'assumption' && <Sparkles className="w-2.5 h-2.5" />}
                  {active.badge}
                </span>
              </div>

              <h3 className="text-[0.9rem] font-bold text-ink leading-snug">
                {active.criterion}
              </h3>

              <p className="text-[0.83rem] text-ink/85 leading-relaxed">
                {active.note}
              </p>

              <p className="mono text-[0.7rem] text-olive pt-1">
                Source: {active.source}
              </p>
            </div>

            <div className="pt-3 border-t border-border space-y-1.5 text-[0.76rem]">
              <div className="flex items-center justify-between">
                <span className="text-olive">Verified checks</span>
                <span className="mono text-green font-medium">1</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-olive">Confirmed issues</span>
                <span className="mono text-red font-medium">1</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-olive">Missing depth / review</span>
                <span className="mono text-[#8B651D] font-medium">1</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-4 py-2 border-t border-border bg-paper/70 text-[0.73rem] text-olive flex flex-wrap items-center justify-between gap-2">
          <span>Interactive annotation preview — click any highlighted line.</span>
          <span className="mono">Verified ≠ AI suggestion</span>
        </div>
      </div>
    </div>
  );
}
