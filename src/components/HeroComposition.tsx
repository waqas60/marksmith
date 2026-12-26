import { useState } from 'react';

type MarkId = '1' | '2' | 'a' | '3';

interface AnnotationItem {
  id: MarkId;
  num: string;
  label: string;
  status: 'got_it' | 'wrong' | 'review';
  detail: string;
  source: string;
}

const ITEMS: AnnotationItem[] = [
  {
    id: '1',
    num: '1',
    label: 'Governing KVL homogeneous ODE',
    status: 'got_it',
    detail: 'Correctly derives L·(d²i/dt²) + R·(di/dt) + i/C = 0 directly from Kirchhoff’s voltage law.',
    source: 'Verified step',
  },
  {
    id: '2',
    num: '2',
    label: 'Characteristic equation roots',
    status: 'got_it',
    detail: 'Correctly maps the second-order ODE into s² + (R/L)s + 1/(LC) = 0.',
    source: 'Verified step',
  },
  {
    id: 'a',
    num: 'a',
    label: 'Sign inverted & missing SI unit (s)',
    status: 'wrong',
    detail: 'Damping factor α must be +R/(2L), not -R/(2L), and settling time needs explicit seconds (s).',
    source: 'First-error mark',
  },
  {
    id: '3',
    num: '3',
    label: 'State linearity & component assumptions',
    status: 'review',
    detail: 'Overclaims safety under “all loads”. At undergraduate/master’s depth, specify constant linear R, L, C.',
    source: 'AI suggestion · review',
  },
];

function Checkbox({ state }: { state: 'got_it' | 'wrong' | 'review' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="w-5 h-5 shrink-0 mt-0.5">
      <path
        d="M4 5.5C9.5 4.2 15.2 4.8 19.6 5C20.2 10 19.4 15.2 19 19.6C13.6 20.1 8.4 19.4 4.2 19.1C3.9 14.3 4.3 9.7 4 5.5Z"
        stroke={state === 'review' ? '#6f675a' : '#1b1915'}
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
      {state === 'review' && (
        <path d="M12 7.2V13.2M12 16.6H12.01" stroke="#6b4e00" strokeWidth="2.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

/**
 * Reference-matched ruled notebook paper (.paper.holes) + tilted checklist card.
 * Showcases an undergraduate/postgraduate engineering derivation — no shallow 3(x-2)=12 demo.
 */
export function HeroComposition() {
  const [selected, setSelected] = useState<MarkId>('a');
  const [hovered, setHovered] = useState<MarkId | null>(null);
  const activeId = hovered || selected;
  const activeItem = ITEMS.find((i) => i.id === activeId) || ITEMS[2];

  const markClass = (id: MarkId, base: string) =>
    `${base} cursor-pointer transition-all ${activeId === id ? 'mark-active' : ''}`;

  return (
    <div className="min-w-0 w-full">
      <div className="grid grid-cols-1 gap-x-10 gap-y-9 desk:grid-cols-[minmax(0,1fr)_19.5rem] items-start">
        {/* Ruled notebook paper with tape & binder holes */}
        <div className="paper-sheet paper-holes pl-9 pr-5 sm:pl-20 sm:pr-10 pt-8 pb-8 desk:-rotate-[0.6deg] min-w-0">
          <div className="tape" aria-hidden="true" />

          {/* Header row prevents mobile overlap */}
          <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
            <div className="min-w-0 flex-1">
              <p className="font-bold text-ink type text-[0.98rem] sm:text-[1.06rem] leading-[var(--rule)]">
                Q1. Derive the step-response damping condition for a series RLC network and evaluate settling time.
              </p>
              <p className="italic text-olive text-[0.92rem] mt-1">
                an undergraduate engineering answer, marked line by line:
              </p>
            </div>

            {/* Hand-drawn red loop */}
            <div className="relative flex flex-col items-center shrink-0 w-[6.5rem] sm:w-[7.8rem] select-none">
              <div className="relative flex items-center justify-center w-full h-[4.4rem] sm:h-[4.9rem]">
                <svg aria-hidden="true" viewBox="0 0 132 82" fill="none" className="absolute inset-0 w-full h-full">
                  <path
                    d="M64 8C29 6 6 22 8 44C10 66 36 77 70 75C105 73 126 55 123 36C120 17 94 7 58 10"
                    stroke="#c8202a"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    className="draw-loop"
                  />
                </svg>
                <span className="hand text-[2.25rem] sm:text-[2.7rem] text-red relative z-10">
                  2/3
                </span>
              </div>
              <span className="hand text-[1.25rem] sm:text-[1.4rem] text-red -mt-1 -rotate-2">
                so close!
              </span>
            </div>
          </div>

          <div className="type text-[0.96rem] sm:text-[1.04rem] leading-[var(--rule)] text-ink space-y-2 mt-3">
            <p className="break-words">
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSelected('1')}
                onMouseEnter={() => setHovered('1')}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected('1')}
                className={markClass('1', 'mark-proven')}
              >
                L·(d²i/dt²) + R·(di/dt) + i/C = 0
              </span>
              <span className="hand text-[1.28rem] text-red ml-1.5 whitespace-nowrap">✓ 1</span>
              {'. '}
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSelected('2')}
                onMouseEnter={() => setHovered('2')}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected('2')}
                className={markClass('2', 'mark-proven')}
              >
                s² + (R/L)s + 1/(LC) = 0
              </span>
              <span className="hand text-[1.28rem] text-red ml-1.5 whitespace-nowrap">✓ 2</span>
              {'.'}
            </p>

            <p className="break-words">
              {'Solving gives '}
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSelected('a')}
                onMouseEnter={() => setHovered('a')}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected('a')}
                className={markClass('a', 'mark-wrong')}
              >
                α = -R/(2L), settling ≈ 4.6
              </span>
              <span className="hand text-[1.28rem] text-red ml-1.5 whitespace-nowrap">× a</span>
              {'. '}
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSelected('3')}
                onMouseEnter={() => setHovered('3')}
                onMouseLeave={() => setHovered(null)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected('3')}
                className={markClass('3', 'mark-hearing')}
              >
                Therefore the circuit settles safely under all operating loads.
              </span>
              <span className="hand text-[1.2rem] text-amber ml-1.5 whitespace-nowrap">? 3</span>
            </p>

            <div className="pt-4 mt-2 border-t border-dashed border-rule space-y-1.5">
              <p className="hand text-[1.35rem] sm:text-[1.48rem] text-red leading-snug">
                × a Damping sign inverted during shift; final settling time lacks SI units (s).
              </p>
              <p className="hand text-[1.28rem] sm:text-[1.38rem] text-red leading-snug">
                next question: “Under what linearity and tolerance assumptions does your conclusion hold?”
              </p>
            </div>
          </div>
        </div>

        {/* Tilted checklist card (.card) */}
        <aside className="studio-panel p-5 desk:mt-8 desk:-ml-4 desk:rotate-[1.2deg] min-w-0">
          <div className="flex items-baseline justify-between pb-2.5 border-b-2 border-margin">
            <span className="hand text-[1.55rem] text-red">checking against…</span>
            <span className="hand text-[1.4rem] text-red">2/3</span>
          </div>

          <ul className="divide-y divide-rule mt-1">
            {ITEMS.filter((i) => i.status !== 'wrong').map((item) => (
              <li
                key={item.id}
                onMouseEnter={() => setHovered(item.id)}
                onMouseLeave={() => setHovered(null)}
              >
                <button
                  type="button"
                  onClick={() => setSelected(item.id)}
                  className={`w-full text-left flex items-start gap-2.5 py-2.5 px-2 -mx-2 rounded cursor-pointer border-0 bg-transparent transition-colors ${
                    activeId === item.id ? 'bg-desk/80' : 'hover:bg-desk/45'
                  }`}
                >
                  <Checkbox state={item.status} />
                  <div className="min-w-0">
                    <p className="text-[0.9rem] font-semibold text-ink leading-snug">
                      <span className="type">{item.num}</span>{' '}
                      <span className={item.status === 'got_it' ? 'mark-proven' : 'mark-hearing'}>
                        {item.label}
                      </span>
                    </p>
                    <p
                      className="hand text-[1.18rem] mt-0.5"
                      style={{ color: item.status === 'got_it' ? '#c8202a' : '#6b4e00' }}
                    >
                      {item.status === 'got_it' ? 'got it' : 'needs assumption'}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>

          <div className="pt-2.5 mt-1 border-t border-rule">
            <p className="hand text-[1.35rem] text-red mb-1">not quite right</p>
            <button
              type="button"
              onClick={() => setSelected('a')}
              onMouseEnter={() => setHovered('a')}
              onMouseLeave={() => setHovered(null)}
              className={`w-full text-left flex items-start gap-2.5 py-1.5 px-2 -mx-2 rounded cursor-pointer border-0 bg-transparent transition-colors ${
                activeId === 'a' ? 'bg-desk/80' : 'hover:bg-desk/45'
              }`}
            >
              <Checkbox state="wrong" />
              <span className="text-[0.88rem] font-semibold text-ink leading-snug">
                <span className="type">a</span>{' '}
                <span className="mark-wrong">Sign inverted & missing SI unit (s)</span>
              </span>
            </button>
          </div>

          <div className="mt-3 pt-2.5 border-t border-dashed border-border text-[0.8rem] space-y-1">
            <p className="mono text-[0.68rem] uppercase tracking-[0.06em] text-olive">
              {activeItem.source}
            </p>
            <p className="text-ink/90 leading-snug">{activeItem.detail}</p>
          </div>
        </aside>
      </div>

      <p className="mt-5 text-[0.88rem] text-olive max-w-[44rem]">
        Annotation preview — click or hover any highlighted phrase or checklist row. Every mark links directly to the exact line on your paper and separates verified checks from AI suggestions.
      </p>
    </div>
  );
}
