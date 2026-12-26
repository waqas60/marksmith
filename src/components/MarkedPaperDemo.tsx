import { useEffect, useRef, useState } from 'react';
import { Play, Square, Check, RotateCcw } from 'lucide-react';
import { checkCorrection } from '../lib/api';
import { HandCheckbox, PenCross, PenTick, RedScoreLoop } from './HandDrawn';

interface DemoStep {
  id: string;
  num: number;
  text: string;
  rule: string;
  note: string;
  urduHint: string;
  verdict: 'correct' | 'incorrect' | 'dependent';
}

const DEMO_PROBLEM = {
  originalText: 'Solve 3(x - 2) = 12',
  normalizedExpression: '3*(x-2)=12',
  variable: 'x',
  taskType: 'solve' as const,
};

const INITIAL_DEMO_STEPS: DemoStep[] = [
  {
    id: 'step-1',
    num: 1,
    text: '3x - 6 = 12',
    rule: 'Distributive Law',
    note: 'Distributed 3 to both x and -2 cleanly.',
    urduHint: 'Shabash! Bracket bilkul sahi khola hai.',
    verdict: 'correct',
  },
  {
    id: 'step-2',
    num: 2,
    text: '3x = 12 - 6',
    rule: 'Transposition / Inverse Operation',
    note: 'Sign error: -6 stayed -6 instead of adding 6 to both sides.',
    urduHint:
      'Yahan tumne minus 6 ko doosri taraf le ja kar minus hi rakha hai. Socho, agar dono taraf 6 add karein, toh equation kya banegi?',
    verdict: 'incorrect',
  },
  {
    id: 'step-3',
    num: 3,
    text: 'x = 2',
    rule: 'Follow-Through Dependency',
    note: 'Follows your step 2, so it depends on fixing the sign error above first.',
    urduHint: 'Yeh step upar wali ghalti ki wajah se badla hai. Pehle step 2 theek karo.',
    verdict: 'dependent',
  },
];

interface MarkedPaperDemoProps {
  onOpenFullSample: () => void;
}

export function MarkedPaperDemo({ onOpenFullSample }: MarkedPaperDemoProps) {
  const [selectedId, setSelectedId] = useState<string>('step-2');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [revealedCount, setRevealedCount] = useState<number>(3);
  const [typedChars, setTypedChars] = useState<number>(999);

  // Live inline correction loop right inside the hero sample
  const [correctionInput, setCorrectionInput] = useState('');
  const [finalInput, setFinalInput] = useState('');
  const [stage, setStage] = useState<'fix-step-2' | 'fix-step-3' | 'resolved'>('fix-step-2');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; urdu?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [correctedStep2, setCorrectedStep2] = useState<string | null>(null);
  const [correctedStep3, setCorrectedStep3] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const stopReplay = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    setIsReplaying(false);
    setRevealedCount(3);
    setTypedChars(999);
  };

  const startReplay = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    setIsReplaying(true);
    setRevealedCount(0);
    setTypedChars(0);

    // Step-by-step animated writing & marking replay
    const schedule = (fn: () => void, ms: number) => {
      timersRef.current.push(window.setTimeout(fn, ms));
    };

    const fullTextLen = INITIAL_DEMO_STEPS.reduce((a, s) => a + s.text.length, 0);
    let c = 0;
    const stepMs = 42;
    for (let i = 1; i <= fullTextLen; i++) {
      c += stepMs;
      const val = i;
      schedule(() => setTypedChars(val), c);
    }

    schedule(() => setRevealedCount(1), c + 280);
    schedule(() => {
      setRevealedCount(2);
      setSelectedId('step-2');
    }, c + 920);
    schedule(() => setRevealedCount(3), c + 1500);
    schedule(() => setIsReplaying(false), c + 1850);
  };

  const activeId = hoveredId || selectedId;

  const currentSteps = INITIAL_DEMO_STEPS.map((s) => {
    if (s.id === 'step-2' && correctedStep2) {
      return {
        ...s,
        text: correctedStep2,
        verdict: 'correct' as const,
        note: 'Corrected and verified by the math checker.',
      };
    }
    if (s.id === 'step-3' && correctedStep3) {
      return {
        ...s,
        text: correctedStep3,
        verdict: 'correct' as const,
        note: 'Final value x = 6 verified against 3(x - 2) = 12.',
      };
    }
    if (s.id === 'step-3' && correctedStep2 && !correctedStep3) {
      return {
        ...s,
        verdict: 'incorrect' as const,
        note: `Now update this line from "${correctedStep2}" to solve for x.`,
      };
    }
    return s;
  });

  const handleResetDemo = () => {
    setStage('fix-step-2');
    setCorrectedStep2(null);
    setCorrectedStep3(null);
    setCorrectionInput('');
    setFinalInput('');
    setFeedback(null);
    setSelectedId('step-2');
  };

  const handleVerifyStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionInput.trim()) return;
    setChecking(true);
    setFeedback(null);
    try {
      const res = await checkCorrection({
        problem: DEMO_PROBLEM,
        previousVerifiedExpression: '3*x-6=12',
        originalIncorrectExpression: '3*x=12-6',
        proposedExpression: correctionInput,
        stepId: 'step-2',
        subject: 'linear_equation',
      });
      if (res.isCorrect) {
        setCorrectedStep2(correctionInput.trim());
        setStage(res.isFinalSolution ? 'resolved' : 'fix-step-3');
        if (res.isFinalSolution) {
          setCorrectedStep3(correctionInput.trim());
        }
        setFeedback({
          ok: true,
          text: res.explanation,
          urdu: res.hintUrdu,
        });
        setSelectedId(res.isFinalSolution ? 'step-2' : 'step-3');
      } else {
        setFeedback({
          ok: false,
          text: `${res.explanation} ${res.hint}`,
          urdu: res.hintUrdu,
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not verify step right now.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleVerifyStep3 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalInput.trim() || !correctedStep2) return;
    setChecking(true);
    setFeedback(null);
    try {
      const res = await checkCorrection({
        problem: DEMO_PROBLEM,
        previousVerifiedExpression: correctedStep2,
        originalIncorrectExpression: 'x=2',
        proposedExpression: finalInput,
        stepId: 'step-3',
        subject: 'linear_equation',
      });
      if (res.isCorrect) {
        setCorrectedStep3(finalInput.trim());
        setStage('resolved');
        setFeedback({
          ok: true,
          text: res.explanation,
          urdu: res.hintUrdu,
        });
      } else {
        setFeedback({
          ok: false,
          text: `${res.explanation} ${res.hint}`,
          urdu: res.hintUrdu,
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not verify final step.',
      });
    } finally {
      setChecking(false);
    }
  };

  const selectedStep = currentSteps.find((s) => s.id === activeId) || currentSteps[1];
  const scoreLabel =
    stage === 'resolved'
      ? '3/3'
      : correctedStep2
      ? '2/3'
      : '1/3';
  const scoreSub =
    stage === 'resolved'
      ? 'verified!'
      : correctedStep2
      ? 'almost there'
      : 'check step 2';
  const scoreTone = stage === 'resolved' ? 'green' : correctedStep2 ? 'amber' : 'red';

  let charCursor = 0;

  return (
    <section id="example" className="mt-12 sm:mt-14" aria-label="Interactive sample marked paper">
      {/* Replay & sample bar */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-6">
        <button
          type="button"
          onClick={isReplaying ? stopReplay : startReplay}
          className="btn-outline px-4 py-2.5 text-[0.95rem]"
        >
          {isReplaying ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop replay
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              Watch it get marked
            </>
          )}
        </button>

        <p role="status" className="text-[0.95rem] text-soft">
          Sample demonstration — press play, or click any marked line to inspect and fix it.
        </p>
      </div>

      {/* Paper sheet + tilted checklist card */}
      <div className="grid gap-x-9 gap-y-8 desk:grid-cols-[minmax(0,1fr)_20.5rem] items-start">
        {/* Ruled notebook paper */}
        <div className="paper-sheet paper-holes-multi pl-9 pr-5 sm:pl-20 sm:pr-10 pt-8 pb-8 desk:-rotate-[0.6deg] transition-transform">
          <div className="masking-tape" aria-hidden="true" />

          {/* Header row prevents badge overlap on mobile while keeping top-right loop */}
          <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.72rem] sm:text-[0.75rem] uppercase tracking-[0.11em] text-soft font-sans font-semibold mb-1.5">
                <span>Sample demonstration</span>
                <span aria-hidden="true">·</span>
                <span>Linear equation</span>
              </div>

              <p className="type font-bold text-ink text-[1.02rem] sm:text-[1.1rem] leading-[1.4]">
                Q1. Solve{' '}
                <span className="whitespace-nowrap">3(x - 2) = 12</span>
              </p>
              <p className="italic text-soft text-[0.9rem] font-sans mt-1">
                a student’s handwritten working, read line by line:
              </p>
            </div>

            <div className="shrink-0">
              <RedScoreLoop
                label={revealedCount === 0 ? '…' : scoreLabel}
                sublabel={revealedCount === 0 ? 'checking' : scoreSub}
                tone={revealedCount === 0 ? 'amber' : scoreTone}
                animate={!isReplaying}
              />
            </div>
          </div>

          <div className="type text-[1.02rem] sm:text-[1.08rem] leading-[var(--rule)]">
            {/* Working lines */}
            <div className="space-y-1 mt-2">
              {currentSteps.map((step, idx) => {
                const startChar = charCursor;
                charCursor += step.text.length;
                const visibleLen = Math.max(0, Math.min(step.text.length, typedChars - startChar));
                const displayedText = step.text.slice(0, visibleLen);
                const showCaret = isReplaying && typedChars >= startChar && typedChars < charCursor;
                const isMarked = revealedCount > idx;
                const isActive = activeId === step.id;

                const highlightClass = !isMarked
                  ? ''
                  : step.verdict === 'correct'
                  ? 'mark-correct'
                  : step.verdict === 'incorrect'
                  ? 'mark-incorrect'
                  : 'mark-dependent';

                return (
                  <div
                    key={step.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 min-h-[var(--rule)]"
                    onMouseEnter={() => setHoveredId(step.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(step.id)}
                      className="text-left inline-flex items-center gap-2 cursor-pointer bg-transparent border-0 p-0 text-ink"
                    >
                      <span className="text-soft text-[0.88rem] w-5">{step.num}.</span>
                      <span
                        className={`type text-[1.08rem] sm:text-[1.16rem] transition-all ${highlightClass} ${
                          isActive && isMarked ? 'mark-active' : ''
                        }`}
                      >
                        {displayedText || (isReplaying ? '' : step.text)}
                        {showCaret && <span className="type-caret" />}
                      </span>
                    </button>

                    {isMarked && step.verdict === 'correct' && (
                      <span className="inline-flex items-center gap-0.5 text-correct hand text-[1.35rem]">
                        <PenTick className="w-4 h-4" />
                        <span>{step.num}</span>
                      </span>
                    )}

                    {isMarked && step.verdict === 'incorrect' && (
                      <span className="inline-flex items-center gap-0.5 text-pen hand text-[1.35rem]">
                        <PenCross className="w-3.5 h-3.5" />
                        <span>{step.num}</span>
                      </span>
                    )}

                    {isMarked && step.verdict === 'dependent' && (
                      <span className="hand text-[1.25rem] text-[#9A6E16]">
                        depends on step 2
                      </span>
                    )}

                    {/* Original strikethrough shown when corrected */}
                    {step.id === 'step-2' && correctedStep2 && (
                      <span className="text-[0.82rem] text-soft line-through type">
                        was: 3x = 12 - 6
                      </span>
                    )}
                    {step.id === 'step-3' && correctedStep3 && (
                      <span className="text-[0.82rem] text-soft line-through type">
                        was: x = 2
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Handwritten teacher note beneath working */}
            {revealedCount >= 2 && (
              <div className="mt-5 pt-2 border-t border-dashed border-rule space-y-2">
                {stage === 'resolved' ? (
                  <p className="hand text-[1.45rem] sm:text-[1.6rem] text-correct leading-snug">
                    ✓ Corrected and verified: 3(6 - 2) = 3(4) = 12. Clean working.
                  </p>
                ) : (
                  <>
                    <p className="hand text-[1.4rem] sm:text-[1.55rem] text-pen leading-snug">
                      × {stage === 'fix-step-2' ? '2 — Kept -6 when moving it across "=". Add 6 to both sides instead.' : '3 — Good fix on step 2. Now divide both sides by 3.'}
                    </p>
                    <p className="hand text-[1.28rem] sm:text-[1.38rem] text-ink/85 leading-snug">
                      Urdu hint: “{stage === 'fix-step-2' ? INITIAL_DEMO_STEPS[1].urduHint : 'Bilkul sahi! Ab 3x ko x banane ke liye dono taraf 3 se divide karo.'}”
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tilted checklist card */}
        <aside className="index-card p-5 desk:mt-6 desk:-ml-3 desk:rotate-[1.1deg] transition-transform">
          <div className="flex items-baseline justify-between pb-2.5 border-b-2 border-margin">
            <span className="hand text-[1.6rem] text-pen">checking steps…</span>
            <span className="hand text-[1.45rem] text-pen">{scoreLabel}</span>
          </div>

          <ul className="divide-y divide-rule mt-1">
            {currentSteps.map((step) => {
              const isActive = activeId === step.id;
              return (
                <li
                  key={step.id}
                  onMouseEnter={() => setHoveredId(step.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(step.id)}
                    className={`w-full text-left flex items-start gap-3 py-3 px-2 -mx-2 rounded transition-colors cursor-pointer ${
                      isActive ? 'bg-desk' : 'hover:bg-desk/60'
                    }`}
                  >
                    <HandCheckbox state={revealedCount >= step.num ? step.verdict : 'pending'} className="w-5 h-5 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[0.94rem] font-semibold text-ink leading-snug">
                        <span className="type">{step.num}.</span>{' '}
                        <span className={step.verdict === 'correct' ? 'mark-correct' : step.verdict === 'incorrect' ? 'mark-incorrect' : ''}>
                          {step.text}
                        </span>
                      </div>
                      <div className="hand text-[1.2rem] mt-1" style={{
                        color: step.verdict === 'correct' ? '#438569' : step.verdict === 'incorrect' ? '#C94B45' : '#9A6E16',
                      }}>
                        {step.verdict === 'correct'
                          ? 'got it'
                          : step.verdict === 'incorrect'
                          ? 'sign error'
                          : 'depends on step 2'}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Selected step explanation & real correction check */}
          <div className="mt-3 pt-3 border-t-2 border-margin/70">
            <p className="text-[0.78rem] uppercase tracking-[0.08em] text-soft font-semibold">
              {selectedStep.rule}
            </p>
            <p className="text-[0.88rem] text-ink mt-1 leading-snug">
              {selectedStep.note}
            </p>

            {stage === 'fix-step-2' && (
              <form onSubmit={handleVerifyStep2} className="mt-3 space-y-2">
                <label htmlFor="demo-fix-step2" className="block text-[0.8rem] font-semibold text-ink">
                  Try fixing step 2 yourself:
                </label>
                <div className="flex gap-2">
                  <input
                    id="demo-fix-step2"
                    type="text"
                    value={correctionInput}
                    onChange={(e) => setCorrectionInput(e.target.value)}
                    placeholder="e.g. 3x = 12 + 6"
                    className="type flex-1 min-w-0 px-3 py-1.5 text-[0.9rem] bg-desk border border-border rounded-[8px_11px_9px_10px] focus:outline-none focus:border-ink"
                  />
                  <button
                    type="submit"
                    disabled={checking || !correctionInput.trim()}
                    className="btn-ink px-3 py-1.5 text-[0.84rem]"
                  >
                    {checking ? '…' : 'Check'}
                  </button>
                </div>
              </form>
            )}

            {stage === 'fix-step-3' && (
              <form onSubmit={handleVerifyStep3} className="mt-3 space-y-2">
                <label htmlFor="demo-fix-step3" className="block text-[0.8rem] font-semibold text-ink">
                  Now finish solving for x:
                </label>
                <div className="flex gap-2">
                  <input
                    id="demo-fix-step3"
                    type="text"
                    value={finalInput}
                    onChange={(e) => setFinalInput(e.target.value)}
                    placeholder="e.g. x = 6"
                    className="type flex-1 min-w-0 px-3 py-1.5 text-[0.9rem] bg-desk border border-border rounded-[8px_11px_9px_10px] focus:outline-none focus:border-ink"
                  />
                  <button
                    type="submit"
                    disabled={checking || !finalInput.trim()}
                    className="btn-ink px-3 py-1.5 text-[0.84rem]"
                  >
                    {checking ? '…' : 'Verify'}
                  </button>
                </div>
              </form>
            )}

            {feedback && (
              <div
                className={`mt-2.5 p-2.5 rounded text-[0.82rem] leading-snug border ${
                  feedback.ok
                    ? 'bg-correct/10 border-correct/30 text-ink'
                    : 'bg-pen/10 border-pen/30 text-ink'
                }`}
              >
                <p className="font-medium flex items-start gap-1.5">
                  {feedback.ok && <Check className="w-3.5 h-3.5 text-correct mt-0.5 shrink-0" />}
                  <span>{feedback.text}</span>
                </p>
                {feedback.urdu && (
                  <p className="text-soft italic mt-1">{feedback.urdu}</p>
                )}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2 pt-2">
              {stage !== 'fix-step-2' && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1 text-[0.8rem] text-soft hover:text-ink cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset demo
                </button>
              )}
              <button
                type="button"
                onClick={onOpenFullSample}
                className="text-[0.82rem] font-semibold text-ink underline decoration-pen decoration-2 underline-offset-4 hover:opacity-80 cursor-pointer ml-auto"
              >
                Open with Urdu tutor →
              </button>
            </div>
          </div>
        </aside>
      </div>

      <p className="mt-5 text-[0.88rem] text-soft max-w-[44rem]">
        Sample demonstration checked live by Marksmith’s deterministic math engine (not a hardcoded animation).
        No camera, account, or API key required.
      </p>
    </section>
  );
}
