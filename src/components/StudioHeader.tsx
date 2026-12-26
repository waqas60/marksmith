import { useEffect, useState } from 'react';
import { recordVisitorHit } from '../lib/api';

interface StudioHeaderProps {
  activeView: 'home' | 'setup' | 'scan' | 'review' | 'workspace';
  onGoHome: () => void;
  onStartMarking: () => void;
}

const VISITOR_ID_KEY = 'marksmith_visitor_id';

function getOrCreateVisitorId(): string {
  try {
    let id = window.localStorage.getItem(VISITOR_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(VISITOR_ID_KEY, id);
    }
    return id;
  } catch {
    return `v-ephemeral-${Date.now()}`;
  }
}

export function StudioHeader({ activeView, onGoHome }: StudioHeaderProps) {
  const [visitorCount, setVisitorCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const id = getOrCreateVisitorId();
    recordVisitorHit(id)
      .then((count) => {
        if (!cancelled) setVisitorCount(count);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <header className="no-print mx-auto flex w-full max-w-[72rem] shrink-0 items-center justify-between gap-4 px-5 pt-5 pb-3 sm:px-8 sm:pt-6">
      <button
        type="button"
        onClick={onGoHome}
        className="group relative flex flex-col items-start bg-transparent border-0 p-0 cursor-pointer text-left"
        aria-label="Marksmith home"
      >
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
      </button>

      <div className="flex items-center gap-4">
        {activeView !== 'home' && (
          <button
            type="button"
            onClick={onGoHome}
            className="text-[0.92rem] font-semibold text-olive hover:text-ink underline-offset-[5px] hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            ← Back to desk
          </button>
        )}

        <div
          aria-live="polite"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px_13px_11px_12px] bg-surface border border-line text-[0.86rem] text-ink shadow-[0_2px_0_rgba(27,25,21,0.08)]"
          title="Real unique visitors recorded by the server"
        >
          <span className="w-2 h-2 rounded-full bg-green shrink-0" aria-hidden="true" />
          <span className="type font-semibold tabular-nums">
            {visitorCount === null ? '—' : visitorCount.toLocaleString()}
          </span>
          <span className="text-olive text-[0.82rem]">
            {visitorCount === 1 ? 'visitor' : 'visitors'}
          </span>
        </div>
      </div>
    </header>
  );
}
