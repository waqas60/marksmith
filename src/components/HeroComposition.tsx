import { useState } from 'react';
import { MathFormula } from '../lib/katex';

type MarkId = 'factor' | 'roots';

interface AnnotationItem {
  id: MarkId;
  label: string;
  status: 'got_it' | 'wrong';
  detail: string;
}

const ITEMS: AnnotationItem[] = [
  {
    id: 'factor',
    label: 'Factored the quadratic cleanly',
    status: 'got_it',
    detail: 'Both (−2) and (−3) multiply to +6 and add up to −5.',
  },
  {
    id: 'roots',
    label: 'Flipped signs when solving for x',
    status: 'wrong',
    detail: 'When x − 2 = 0, add 2 to both sides — the sign flips to positive.',
  },
];

function Checkbox({ state }: { state: 'got_it' | 'wrong' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="w-5 h-5 shrink-0 mt-0.5">
      <path
        d="M4 5.5C9.5 4.2 15.2 4.8 19.6 5C20.2 10 19.4 15.2 19 19.6C13.6 20.1 8.4 19.4 4.2 19.1C3.9 14.3 4.3 9.7 4 5.5Z"
        stroke="#1b1915"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {state === 'got_it' && (
        <path
          d="M5.5 12.2L10.2 16.8L20.5 3.5"
          stroke="#c8202a"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {state === 'wrong' && (
        <path
          d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
          stroke="#c8202a"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

/**
 * Simple, easy-to-understand quadratic equation preview on ruled notebook paper.
 * No scores, no marking badges, no technical clutter.
 */
export function HeroComposition() {
  const [selected, setSelected] = useState<MarkId>('roots');
  const [hovered, setHovered] = useState<MarkId | null>(null);
  const activeId = hovered || selected;
  const activeItem = ITEMS.find((i) => i.id === activeId) || ITEMS[1];

  const markClass = (id: MarkId, base: string) =>
    `${base} cursor-pointer transition-all inline-block ${activeId === id ? 'mark-active' : ''}`;

  return (
    <div className="min-w-0 w-full">
      <div className="grid grid-cols-1 gap-x-10 gap-y-9 desk:grid-cols-[minmax(0,1fr)_19.5rem] items-start">
        {/* Ruled notebook paper with masking tape & binder holes */}
        <div className="paper-sheet paper-holes pl-9 pr-5 sm:pl-20 sm:pr-10 pt-8 pb-8 desk:-rotate-[0.6deg] min-w-0">
          <div className="tape" aria-hidden="true" />

          <div className="min-w-0">
            <p className="font-bold text-ink type text-[1.05rem] sm:text-[1.15rem] leading-[var(--rule)]">
              Solve: <MathFormula expr="x^2 - 5x + 6 = 0" />
            </p>
            <p className="italic text-olive text-[0.92rem] mt-1">
              a student’s answer, checked step by step:
            </p>
          </div>

          <div className="type text-[1.02rem] sm:text-[1.12rem] leading-[var(--rule)] text-ink space-y-3 mt-4">
            <div>
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSelected('factor')}
                onMouseEnter={() => setHovered('factor')}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected('factor')}
                className={markClass('factor', 'mark-proven')}
              >
                <MathFormula expr="(x - 2)(x - 3) = 0" />
              </span>
            </div>

            <div>
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSelected('roots')}
                onMouseEnter={() => setHovered('roots')}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected('roots')}
                className={markClass('roots', 'mark-wrong')}
              >
                <MathFormula expr="x = -2 \;\text{ or }\; x = -3" />
              </span>
            </div>

            <div className="pt-4 mt-2 border-t border-dashed border-rule space-y-1.5">
              <p className="hand text-[1.35rem] sm:text-[1.48rem] text-red leading-snug">
                What went wrong: you kept the minus signs instead of flipping them.
              </p>
              <p className="hand text-[1.28rem] sm:text-[1.38rem] text-ink/85 leading-snug">
                Hint: set x − 2 = 0 on its own. What do you get for x?
              </p>
            </div>
          </div>
        </div>

        {/* Tilted checklist card (no scores!) */}
        <aside className="studio-panel p-5 desk:mt-8 desk:-ml-4 desk:rotate-[1.2deg] min-w-0">
          <div className="pb-2.5 border-b-2 border-margin">
            <span className="hand text-[1.55rem] text-red">checking steps…</span>
          </div>

          <ul className="divide-y divide-rule mt-1">
            {ITEMS.map((item) => (
              <li
                key={item.id}
                onMouseEnter={() => setHovered(item.id)}
                onMouseLeave={() => setHovered(null)}
              >
                <button
                  type="button"
                  onClick={() => setSelected(item.id)}
                  className={`w-full text-left flex items-start gap-2.5 py-3 px-2 -mx-2 rounded cursor-pointer border-0 bg-transparent transition-colors ${
                    activeId === item.id ? 'bg-desk/80' : 'hover:bg-desk/45'
                  }`}
                >
                  <Checkbox state={item.status} />
                  <div className="min-w-0">
                    <p className="text-[0.92rem] font-semibold text-ink leading-snug">
                      <span className={item.status === 'got_it' ? 'mark-proven' : 'mark-wrong'}>
                        {item.label}
                      </span>
                    </p>
                    <p
                      className="hand text-[1.18rem] mt-1"
                      style={{ color: item.status === 'got_it' ? '#2c6e31' : '#c8202a' }}
                    >
                      {item.status === 'got_it' ? 'looks good' : 'check signs'}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-3 pt-2.5 border-t border-dashed border-border text-[0.84rem]">
            <p className="text-ink/90 leading-snug">{activeItem.detail}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
