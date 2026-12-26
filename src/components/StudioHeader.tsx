import { MarksmithLogo } from './MarksmithLogo';

interface StudioHeaderProps {
  activeView: 'home' | 'setup' | 'scan' | 'review' | 'workspace';
  onGoHome: () => void;
  onStartMarking: () => void;
}

export function StudioHeader({
  activeView,
  onGoHome,
  onStartMarking,
}: StudioHeaderProps) {
  return (
    <header className="no-print mx-auto flex w-full max-w-[72rem] shrink-0 items-center justify-between gap-4 px-5 pt-5 pb-3 sm:px-8 sm:pt-6">
      <button
        type="button"
        onClick={onGoHome}
        className="group relative flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer text-left"
        aria-label="Marksmith home"
      >
        <MarksmithLogo className="w-7 h-7 shrink-0" />
        <span className="relative inline-flex flex-col items-start">
          <span className="display-heading text-[1.85rem] sm:text-[2rem] leading-none text-ink">
            Marksmith
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 140 12"
            fill="none"
            className="w-[103%] h-[8px] text-red -mt-0.5 transition-transform duration-200 group-hover:scale-x-[1.03]"
            preserveAspectRatio="none"
          >
            <path
              d="M2 7.5C22 2.5 42 10.5 64 6C86 1.5 110 9.5 138 4.5"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </button>

      <nav aria-label="On this page" className="flex items-center gap-6 sm:gap-7 font-semibold text-[0.98rem]">
        {activeView === 'home' ? (
          <>
            <a
              href="#how-it-works"
              className="hidden sm:inline-block text-ink underline-offset-[5px] hover:underline"
            >
              How it marks
            </a>
            <a
              href="#what-we-mark"
              className="hidden sm:inline-block text-ink underline-offset-[5px] hover:underline"
            >
              Subjects
            </a>
            <button
              type="button"
              onClick={onStartMarking}
              className="text-ink underline decoration-red decoration-[2.5px] underline-offset-[5px] hover:opacity-80 cursor-pointer bg-transparent border-0 p-0"
            >
              Mark my work
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onGoHome}
            className="text-olive hover:text-ink underline-offset-[5px] hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            ← Back to desk
          </button>
        )}
      </nav>
    </header>
  );
}
