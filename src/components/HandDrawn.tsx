/**
 * Small hand-drawn SVG marks that give Marksmith its teacher-pen feel,
 * modeled on the editorial notebook aesthetic.
 */

export function BrandSquiggle({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 140 12"
      fill="none"
      className={className}
      preserveAspectRatio="none"
    >
      <path
        d="M2 7.5C22 2.5 42 10.5 64 6C86 1.5 110 9.5 138 4.5"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CurvedMarginArrow({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 28"
      fill="none"
      className={className}
    >
      <path
        d="M60 4C44 17 24 21 6 19"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M14 13L5 19L13 25"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PenTick({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 22 20" fill="none" className={className}>
      <path
        d="M3 11.2L8.3 16.2L19 4"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PenCross({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={className}>
      <path
        d="M4 4L16 16M16 4L4 16"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HandCheckbox({
  state,
  className = 'w-5 h-5 shrink-0',
}: {
  state: 'correct' | 'incorrect' | 'uncertain' | 'dependent' | 'pending';
  className?: string;
}) {
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <path
          d="M4 5.5C9.5 4.2 15.2 4.8 19.6 5C20.2 10 19.4 15.2 19 19.6C13.6 20.1 8.4 19.4 4.2 19.1C3.9 14.3 4.3 9.7 4 5.5Z"
          stroke={state === 'pending' ? '#9C978D' : '#20201E'}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {state === 'correct' && (
          <path
            d="M5.5 12.2L10.2 16.8L20.5 3.5"
            stroke="#438569"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {state === 'incorrect' && (
          <path
            d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
            stroke="#C94B45"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        )}
        {(state === 'uncertain' || state === 'dependent') && (
          <path
            d="M12 7.2V13.2M12 16.6H12.01"
            stroke="#D9A441"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        )}
      </svg>
    </span>
  );
}

export function RedScoreLoop({
  label,
  sublabel,
  tone = 'red',
  animate = true,
}: {
  label: string;
  sublabel: string;
  tone?: 'red' | 'green' | 'amber';
  animate?: boolean;
}) {
  const color = tone === 'green' ? '#438569' : tone === 'amber' ? '#D9A441' : '#C94B45';
  return (
    <div className="relative flex flex-col items-center select-none w-[7.2rem] sm:w-[8.2rem]">
      <div className="relative flex items-center justify-center w-full h-[4.6rem] sm:h-[5.2rem]">
        <svg
          aria-hidden="true"
          viewBox="0 0 132 82"
          fill="none"
          className="absolute inset-0 w-full h-full"
        >
          <path
            d="M64 8C29 6 6 22 8 44C10 66 36 77 70 75C105 73 126 55 123 36C120 17 94 7 58 10"
            stroke={color}
            strokeWidth="2.8"
            strokeLinecap="round"
            className={animate ? 'draw-loop' : ''}
          />
        </svg>
        <span className="hand text-[2.25rem] sm:text-[2.7rem] relative z-10" style={{ color }}>
          {label}
        </span>
      </div>
      <span className="hand text-[1.25rem] sm:text-[1.45rem] -mt-1 -rotate-2" style={{ color }}>
        {sublabel}
      </span>
    </div>
  );
}
