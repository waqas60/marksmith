import { BrandSquiggle } from './HandDrawn';

interface HeaderProps {
  onGoHome: () => void;
  onStartCheck: () => void;
  activeView: 'home' | 'scan' | 'review' | 'mark';
}

export function Header({ onGoHome, onStartCheck, activeView }: HeaderProps) {
  return (
    <header className="no-print flex shrink-0 items-center justify-between gap-4 pt-5 pb-3 sm:pt-6">
      <button
        type="button"
        onClick={onGoHome}
        className="group relative flex flex-col items-start cursor-pointer bg-transparent border-0 p-0 text-left"
        aria-label="Marksmith home"
      >
        <span className="display-heading text-[1.85rem] sm:text-[2.05rem] leading-none text-ink">
          Marksmith
        </span>
        <BrandSquiggle className="w-[104%] h-[9px] text-pen -mt-0.5 transition-transform duration-200 group-hover:scale-x-[1.03]" />
      </button>

      <nav aria-label="On this page" className="flex items-center gap-5 sm:gap-7">
        {activeView === 'home' ? (
          <>
            <a
              href="#how-it-marks"
              className="hidden sm:inline-block text-[0.98rem] font-semibold text-ink underline-offset-[5px] hover:underline"
            >
              How it marks
            </a>
            <a
              href="#samples"
              className="hidden sm:inline-block text-[0.98rem] font-semibold text-ink underline-offset-[5px] hover:underline"
            >
              Samples
            </a>
          </>
        ) : (
          <button
            type="button"
            onClick={onGoHome}
            className="text-[0.96rem] font-semibold text-soft hover:text-ink underline-offset-[5px] hover:underline cursor-pointer"
          >
            ← Back to desk
          </button>
        )}

        <button
          type="button"
          onClick={onStartCheck}
          className="text-[0.96rem] font-semibold text-ink underline decoration-pen decoration-2 underline-offset-[5px] hover:opacity-80 cursor-pointer"
        >
          Check my working
        </button>
      </nav>
    </header>
  );
}
