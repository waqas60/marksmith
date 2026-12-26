import { ArrowRight } from 'lucide-react';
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
    <header className="no-print sticky top-0 z-30 bg-paper/92 backdrop-blur-sm border-b border-border/80">
      <div className="mx-auto max-w-[78rem] px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2.5 bg-transparent border-0 p-0 cursor-pointer group"
          aria-label="Marksmith home"
        >
          <MarksmithLogo className="w-7 h-7 transition-transform duration-200 group-hover:scale-[1.04]" />
          <span className="editorial font-semibold text-[1.45rem] tracking-[-0.03em] text-ink leading-none">
            Marksmith
          </span>
        </button>

        <nav aria-label="Primary" className="flex items-center gap-5 sm:gap-7">
          {activeView === 'home' ? (
            <>
              <a
                href="#how-it-works"
                className="hidden md:inline-block text-[0.9rem] font-medium text-olive hover:text-ink transition-colors"
              >
                How it works
              </a>
              <a
                href="#what-we-mark"
                className="hidden md:inline-block text-[0.9rem] font-medium text-olive hover:text-ink transition-colors"
              >
                What we mark
              </a>
              <a
                href="#for-students"
                className="hidden md:inline-block text-[0.9rem] font-medium text-olive hover:text-ink transition-colors"
              >
                For students
              </a>
            </>
          ) : (
            <button
              type="button"
              onClick={onGoHome}
              className="text-[0.9rem] font-medium text-olive hover:text-ink cursor-pointer"
            >
              ← Studio overview
            </button>
          )}

          <button
            type="button"
            onClick={onStartMarking}
            className="ms-btn-primary px-4 py-2 text-[0.88rem]"
          >
            Start marking
            <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
          </button>
        </nav>
      </div>
    </header>
  );
}
