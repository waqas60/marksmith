import { Printer, Share2, Check } from 'lucide-react';
import { useState } from 'react';
import type { AppliedCorrection, MarkingResult } from '../types';

interface FinalSummaryProps {
  result: MarkingResult;
  appliedCorrections: AppliedCorrection[];
  onStartAnother: () => void;
}

export function FinalSummary({
  result,
  appliedCorrections,
  onStartAnother,
}: FinalSummaryProps) {
  const [copied, setCopied] = useState(false);

  const initialIncorrect = result.summary.incorrectSteps;
  const resolvedCount = appliedCorrections.length;
  const remainingMistakes = result.steps.filter(
    (s) => s.verdict === 'incorrect' && !appliedCorrections.some((c) => c.stepId === s.id)
  ).length;

  const summaryLine = `${result.summary.totalSteps} ${
    result.summary.totalSteps === 1 ? 'step' : 'steps'
  } checked. ${initialIncorrect} ${
    initialIncorrect === 1 ? 'mistake' : 'mistakes'
  } found. ${resolvedCount} ${
    resolvedCount === 1 ? 'correction' : 'corrections'
  } completed.`;

  const firstMistake = result.steps.find((s) => s.isFirstError);

  const handleShare = async () => {
    const text = [
      `Marksmith — ${result.problem.originalText}`,
      summaryLine,
      firstMistake ? `First mistake: ${firstMistake.originalText} (${firstMistake.mathematicalRule})` : 'No mistakes found.',
      appliedCorrections.length
        ? `Corrections:\n${appliedCorrections
            .map((c) => `- ${c.originalExpression} → ${c.correctedExpression}`)
            .join('\n')}`
        : '',
      result.summary.verifiedFinalAnswer && remainingMistakes === 0
        ? `Verified solution: ${result.summary.verifiedFinalAnswer}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <section className="mt-10 pt-8 border-t-2 border-dashed border-border space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="hand text-[1.45rem] text-pen">marking receipt</p>
          <h2 className="display-heading text-[1.9rem] sm:text-[2.4rem] text-ink leading-tight">
            {summaryLine}
          </h2>
          <p className="text-soft text-[0.94rem] mt-1">
            Factual step summary — no fabricated exam percentages or arbitrary grades.
          </p>
        </div>

        <div className="no-print flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-outline px-4 py-2 text-[0.88rem]"
          >
            <Printer className="w-4 h-4" />
            Print sheet
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="btn-outline px-4 py-2 text-[0.88rem]"
          >
            {copied ? <Check className="w-4 h-4 text-correct" /> : <Share2 className="w-4 h-4" />}
            {copied ? 'Copied summary' : 'Copy summary'}
          </button>
        </div>
      </div>

      {/* Concise breakdown */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="index-card p-4">
          <span className="text-[0.78rem] uppercase tracking-[0.08em] text-soft">Checked</span>
          <p className="display-heading text-[1.8rem] text-ink mt-1">{result.summary.totalSteps}</p>
          <span className="text-[0.82rem] text-soft">recognized steps</span>
        </div>
        <div className="index-card p-4">
          <span className="text-[0.78rem] uppercase tracking-[0.08em] text-correct">Correct</span>
          <p className="display-heading text-[1.8rem] text-correct mt-1">
            {result.summary.correctSteps}
          </p>
          <span className="text-[0.82rem] text-soft">verified steps</span>
        </div>
        <div className="index-card p-4">
          <span className="text-[0.78rem] uppercase tracking-[0.08em] text-pen">Mistakes</span>
          <p className="display-heading text-[1.8rem] text-pen mt-1">
            {result.summary.incorrectSteps}
          </p>
          <span className="text-[0.82rem] text-soft">
            {resolvedCount} corrected
          </span>
        </div>
        <div className="index-card p-4">
          <span className="text-[0.78rem] uppercase tracking-[0.08em] text-[#9A6E16]">Needs review</span>
          <p className="display-heading text-[1.8rem] text-[#9A6E16] mt-1">
            {result.summary.uncertainSteps}
          </p>
          <span className="text-[0.82rem] text-soft">uncertain lines</span>
        </div>
      </div>

      {/* Side-by-side original vs corrected work */}
      {appliedCorrections.length > 0 && (
        <div className="index-card p-5 space-y-3">
          <h3 className="font-bold text-ink">Original vs corrected work</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {appliedCorrections.map((c, idx) => (
              <div key={idx} className="contents">
                <div className="p-3 rounded bg-pen/8 border border-pen/25">
                  <span className="block text-[0.74rem] uppercase tracking-[0.08em] text-pen">
                    Original
                  </span>
                  <span className="type text-[1rem] line-through text-ink/80">
                    {c.originalExpression}
                  </span>
                </div>
                <div className="p-3 rounded bg-correct/10 border border-correct/30">
                  <span className="block text-[0.74rem] uppercase tracking-[0.08em] text-correct">
                    Corrected & verified
                  </span>
                  <span className="type text-[1rem] font-bold text-ink">
                    {c.correctedExpression}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Concepts to improve & final verified solution */}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="index-card p-5">
          <h3 className="font-bold text-ink mb-2">Concepts to practice</h3>
          {result.summary.conceptsToImprove.length > 0 ? (
            <ul className="space-y-1.5 text-[0.94rem] text-ink/90 list-disc list-inside">
              {result.summary.conceptsToImprove.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.92rem] text-soft">
              Every verified line followed valid rules cleanly.
            </p>
          )}
        </div>

        <div className="index-card p-5">
          <h3 className="font-bold text-ink mb-2">Verified solution</h3>
          {result.summary.verifiedFinalAnswer && remainingMistakes === 0 ? (
            <p className="type text-[1.2rem] font-bold text-correct">
              {result.summary.verifiedFinalAnswer}
            </p>
          ) : (
            <p className="text-[0.92rem] text-soft">
              Finish correcting the highlighted step above to reveal the verified final answer.
            </p>
          )}
        </div>
      </div>

      <div className="no-print pt-2">
        <button type="button" onClick={onStartAnother} className="btn-ink px-6 py-3 text-[0.98rem]">
          Check another page
        </button>
      </div>
    </section>
  );
}
