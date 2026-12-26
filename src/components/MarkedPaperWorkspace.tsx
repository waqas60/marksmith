import { useState } from 'react';
import { MessageSquareHeart, CheckCircle2, AlertTriangle, HelpCircle } from 'lucide-react';
import type {
  AppliedCorrection,
  CorrectionVerification,
  MarkingResult,
  ProblemInfo,
} from '../types';
import { HandCheckbox, PenCross, PenTick, RedScoreLoop } from './HandDrawn';
import { UrduTutorPanel } from './UrduTutorPanel';
import { FinalSummary } from './FinalSummary';

interface MarkedPaperWorkspaceProps {
  imageDataUrl: string | null;
  problem: ProblemInfo;
  result: MarkingResult;
  appliedCorrections: AppliedCorrection[];
  disclosureText: string;
  isSample: boolean;
  onApplyCorrection: (
    stepId: string,
    originalExpr: string,
    correctedExpr: string,
    verification: CorrectionVerification
  ) => void;
  onEditTranscription: () => void;
  onStartAnother: () => void;
}

export function MarkedPaperWorkspace({
  imageDataUrl,
  problem,
  result,
  appliedCorrections,
  disclosureText,
  isSample,
  onApplyCorrection,
  onEditTranscription,
  onStartAnother,
}: MarkedPaperWorkspaceProps) {
  const defaultSelected =
    result.summary.firstErrorStepId || result.steps[0]?.id || '';
  const [selectedStepId, setSelectedStepId] = useState<string>(defaultSelected);
  const [tutorOpen, setTutorOpen] = useState(false);

  const selectedStep =
    result.steps.find((s) => s.id === selectedStepId) || result.steps[0];

  const isStepCorrected = (stepId: string) =>
    appliedCorrections.some((c) => c.stepId === stepId);

  const getCorrectionForStep = (stepId: string) =>
    appliedCorrections.find((c) => c.stepId === stepId);

  const effectiveVerdict = (stepId: string, originalVerdict: MarkingResult['steps'][number]['verdict']) =>
    isStepCorrected(stepId) ? 'correct' : originalVerdict;

  // Previous verified expression for deterministic correction checking
  const getPrevVerifiedExpr = (stepIndex: number): string => {
    for (let i = stepIndex - 1; i >= 0; i--) {
      const prev = result.steps[i];
      const corr = getCorrectionForStep(prev.id);
      if (corr) return corr.correctedExpression;
      if (prev.verdict === 'correct') return prev.normalizedExpression || prev.originalText;
    }
    return result.problem.normalizedExpression || problem.originalText;
  };

  const verifiedStepsList = selectedStep
    ? result.steps
        .slice(0, selectedStep.index)
        .filter((s) => s.verdict === 'correct' || isStepCorrected(s.id))
        .map((s) => getCorrectionForStep(s.id)?.correctedExpression || s.originalText)
    : [];

  const totalCorrectNow = result.steps.filter(
    (s) => s.verdict === 'correct' || isStepCorrected(s.id)
  ).length;
  const unresolvedCount = result.steps.filter(
    (s) => s.verdict === 'incorrect' && !isStepCorrected(s.id)
  ).length;

  const hasBoundingBoxes =
    Boolean(imageDataUrl) && result.steps.some((s) => Boolean(s.boundingBox));

  return (
    <section className="max-w-[70rem] mx-auto pt-4 pb-20">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="hand text-[1.45rem] text-pen">
            {isSample ? 'sample demonstration · ' : ''}marked working
          </p>
          <h1 className="display-heading text-[2rem] sm:text-[2.8rem] leading-[1.04] text-ink">
            {result.problem.originalText}
          </h1>
          <p className="text-soft mt-1.5 text-[0.95rem]">
            {result.summary.summaryLine}
            {appliedCorrections.length > 0 &&
              ` ${appliedCorrections.length} ${
                appliedCorrections.length === 1 ? 'correction' : 'corrections'
              } verified.`}
          </p>
        </div>

        <div className="no-print flex items-center gap-3">
          <button
            type="button"
            onClick={onEditTranscription}
            className="text-[0.9rem] font-semibold text-soft hover:text-ink underline underline-offset-4 cursor-pointer"
          >
            Edit transcription
          </button>
        </div>
      </div>

      {/* Main layout: Paper central, selected error & Urdu tutor beside it */}
      <div className="grid gap-8 desk:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)] items-start">
        {/* PAPER COLUMN (sticky on desktop so the paper stays central beside the Urdu tutor) */}
        <div className="space-y-6 desk:sticky desk:top-6">
          {/* Captured image with teacher overlays when bounding boxes exist */}
          {hasBoundingBoxes && imageDataUrl && (
            <div className="index-card p-3 sm:p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[0.78rem] font-semibold uppercase tracking-[0.08em] text-soft">
                  Your original paper (tap any mark)
                </span>
                <span className="hand text-[1.2rem] text-pen">annotated live</span>
              </div>
              <div className="relative rounded overflow-hidden border border-border bg-desk">
                <img
                  src={imageDataUrl}
                  alt="Your handwritten solution with teacher marks"
                  className="block w-full h-auto"
                />
                {result.steps.map((step) => {
                  const box = step.boundingBox;
                  if (!box) return null;
                  const verdict = effectiveVerdict(step.id, step.verdict);
                  const isActive = step.id === selectedStepId;
                  const borderColor =
                    verdict === 'correct'
                      ? 'border-correct bg-correct/12'
                      : verdict === 'incorrect'
                      ? 'border-pen bg-pen/14'
                      : 'border-uncertain bg-uncertain/18';

                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => {
                        setSelectedStepId(step.id);
                        setTutorOpen(false);
                      }}
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.width * 100}%`,
                        height: `${box.height * 100}%`,
                      }}
                      className={`absolute border-2 rounded-sm transition-all cursor-pointer ${borderColor} ${
                        isActive ? 'ring-2 ring-ink ring-offset-1' : ''
                      }`}
                      aria-label={`Step ${step.index + 1}: ${verdict}`}
                    >
                      <span
                        className="absolute -right-6 -top-2 hand text-[1.2rem] px-1.5 rounded bg-paper border border-border shadow-sm"
                        style={{
                          color:
                            verdict === 'correct'
                              ? '#438569'
                              : verdict === 'incorrect'
                              ? '#C94B45'
                              : '#9A6E16',
                        }}
                      >
                        {verdict === 'correct' ? '✓' : verdict === 'incorrect' ? '×' : '?'} {step.index + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ruled teacher-marked notebook sheet */}
          <div className="paper-sheet paper-holes-multi pl-9 pr-5 sm:pl-20 sm:pr-9 pt-8 pb-8">
            <div className="masking-tape" aria-hidden="true" />

            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div className="min-w-0 flex-1">
                <p className="type font-bold text-ink text-[1.04rem] sm:text-[1.1rem] leading-[1.35]">
                  {result.problem.originalText}
                </p>
                <p className="font-sans italic text-[0.88rem] text-soft mt-1">
                  Select any line to see the rule, mistake evidence, and Urdu tutor hint:
                </p>
              </div>

              <div className="shrink-0">
                <RedScoreLoop
                  label={`${totalCorrectNow}/${result.steps.length}`}
                  sublabel={unresolvedCount === 0 ? 'verified!' : 'keep going'}
                  tone={unresolvedCount === 0 ? 'green' : 'red'}
                />
              </div>
            </div>

            <div className="type space-y-2">
              <div className="space-y-2">
                {result.steps.map((step) => {
                  const verdict = effectiveVerdict(step.id, step.verdict);
                  const corrected = getCorrectionForStep(step.id);
                  const isActive = step.id === selectedStepId;

                  const hlClass =
                    verdict === 'correct'
                      ? 'mark-correct'
                      : verdict === 'incorrect'
                      ? 'mark-incorrect'
                      : verdict === 'uncertain'
                      ? 'mark-uncertain'
                      : 'mark-dependent';

                  return (
                    <div key={step.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStepId(step.id);
                          setTutorOpen(false);
                        }}
                        className={`w-full text-left flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 px-2 -mx-2 rounded transition-colors cursor-pointer ${
                          isActive ? 'bg-desk/70' : 'hover:bg-desk/40'
                        }`}
                      >
                        <HandCheckbox state={verdict} className="w-5 h-5 shrink-0" />
                        <span className="text-soft text-[0.86rem]">{step.index + 1}.</span>
                        <span
                          className={`type text-[1.06rem] sm:text-[1.12rem] ${hlClass} ${
                            isActive ? 'mark-active' : ''
                          }`}
                        >
                          {corrected ? corrected.correctedExpression : step.originalText}
                        </span>

                        {verdict === 'correct' && (
                          <span className="inline-flex items-center gap-0.5 text-correct hand text-[1.3rem]">
                            <PenTick className="w-4 h-4" />
                            <span>{corrected ? 'fixed' : 'ok'}</span>
                          </span>
                        )}
                        {verdict === 'incorrect' && (
                          <span className="inline-flex items-center gap-0.5 text-pen hand text-[1.3rem]">
                            <PenCross className="w-3.5 h-3.5" />
                            <span>{step.isFirstError ? 'first error' : 'error'}</span>
                          </span>
                        )}
                        {verdict === 'uncertain' && (
                          <span className="hand text-[1.25rem] text-[#9A6E16]">
                            needs review
                          </span>
                        )}
                        {verdict === 'dependent' && (
                          <span className="hand text-[1.25rem] text-[#9A6E16]">
                            depends on earlier error
                          </span>
                        )}
                      </button>

                      {corrected && (
                        <p className="pl-9 text-[0.8rem] text-soft line-through type">
                          original: {step.originalText}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* SIDE DETAIL & URDU TUTOR COLUMN */}
        <div className="space-y-4">
          {selectedStep && (
            <div className="index-card p-5 space-y-4 desk:rotate-[0.6deg]">
              <div className="flex items-start justify-between gap-3 border-b-2 border-margin pb-3">
                <div>
                  <span className="hand text-[1.45rem] text-pen">
                    step {selectedStep.index + 1} note
                  </span>
                  <h2 className="type font-bold text-[1.08rem] text-ink mt-0.5">
                    {getCorrectionForStep(selectedStep.id)?.correctedExpression ||
                      selectedStep.originalText}
                  </h2>
                </div>

                {effectiveVerdict(selectedStep.id, selectedStep.verdict) === 'correct' && (
                  <CheckCircle2 className="w-5 h-5 text-correct shrink-0 mt-1" />
                )}
                {effectiveVerdict(selectedStep.id, selectedStep.verdict) === 'incorrect' && (
                  <AlertTriangle className="w-5 h-5 text-pen shrink-0 mt-1" />
                )}
                {(effectiveVerdict(selectedStep.id, selectedStep.verdict) === 'uncertain' ||
                  effectiveVerdict(selectedStep.id, selectedStep.verdict) === 'dependent') && (
                  <HelpCircle className="w-5 h-5 text-[#9A6E16] shrink-0 mt-1" />
                )}
              </div>

              <div className="space-y-3 text-[0.93rem]">
                <div>
                  <span className="block text-[0.74rem] uppercase tracking-[0.08em] text-soft font-semibold">
                    Mathematical rule
                  </span>
                  <p className="font-semibold text-ink">{selectedStep.mathematicalRule}</p>
                </div>

                <div>
                  <span className="block text-[0.74rem] uppercase tracking-[0.08em] text-soft font-semibold">
                    What Marksmith found
                  </span>
                  <p className="text-ink/90 leading-snug">{selectedStep.explanation}</p>
                </div>

                <div className="p-2.5 rounded bg-desk border border-border">
                  <span className="block text-[0.72rem] uppercase tracking-[0.08em] text-soft font-semibold">
                    Evidence
                  </span>
                  <p className="type text-[0.84rem] text-ink/90 mt-0.5 break-words">
                    {selectedStep.evidence}
                  </p>
                </div>

                {!isStepCorrected(selectedStep.id) &&
                  selectedStep.verdict !== 'correct' && (
                    <div className="pt-2 space-y-2.5">
                      <p className="text-[0.86rem] text-ink">
                        <strong>Direction:</strong> {selectedStep.correctionDirection}
                      </p>
                      <button
                        type="button"
                        onClick={() => setTutorOpen((v) => !v)}
                        className="btn-ink px-5 py-2.5 text-[0.94rem] w-full"
                      >
                        <MessageSquareHeart className="w-4 h-4" />
                        {tutorOpen ? 'Hide Urdu teacher' : 'Teach me in Urdu'}
                      </button>
                    </div>
                  )}
              </div>
            </div>
          )}

          {tutorOpen && selectedStep && (
            <UrduTutorPanel
              problem={problem}
              previousVerifiedExpression={getPrevVerifiedExpr(selectedStep.index)}
              verifiedSteps={verifiedStepsList}
              step={selectedStep}
              subject={result.subject}
              disclosureText={disclosureText}
              onClose={() => setTutorOpen(false)}
              onCorrectionVerified={(stepId, correctedExpr, verification) => {
                onApplyCorrection(
                  stepId,
                  selectedStep.originalText,
                  correctedExpr,
                  verification
                );
                // Advance focus to next unresolved mistake if any
                const nextUnresolved = result.steps.find(
                  (s) =>
                    s.id !== stepId &&
                    (s.verdict === 'incorrect' || s.verdict === 'dependent') &&
                    !appliedCorrections.some((c) => c.stepId === s.id)
                );
                if (nextUnresolved && !verification.isFinalSolution) {
                  setSelectedStepId(nextUnresolved.id);
                }
              }}
            />
          )}
        </div>
      </div>

      {/* Final factual marking summary */}
      <FinalSummary
        result={result}
        appliedCorrections={appliedCorrections}
        onStartAnother={onStartAnother}
      />
    </section>
  );
}
