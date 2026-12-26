import { useState } from 'react';
import { Plus, Trash2, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';
import type { ProblemInfo, StepInput } from '../types';

interface TranscriptionReviewProps {
  imageDataUrl: string | null;
  initialProblem: ProblemInfo;
  initialSteps: StepInput[];
  needsReview: boolean;
  reviewReason?: string;
  extractionError?: string | null;
  isExtracting: boolean;
  onConfirmAndMark: (problem: ProblemInfo, steps: StepInput[]) => void;
  onBack: () => void;
  isMarking: boolean;
}

export function TranscriptionReview({
  imageDataUrl,
  initialProblem,
  initialSteps,
  needsReview,
  reviewReason,
  extractionError,
  isExtracting,
  onConfirmAndMark,
  onBack,
  isMarking,
}: TranscriptionReviewProps) {
  const [problemText, setProblemText] = useState(initialProblem.originalText);
  const [problemNorm, setProblemNorm] = useState(initialProblem.normalizedExpression);
  const [steps, setSteps] = useState<StepInput[]>(
    initialSteps.length > 0
      ? initialSteps
      : [
          {
            id: 'step-1',
            originalText: '',
            normalizedExpression: '',
            confidence: 1,
          },
        ]
  );

  const updateStep = (id: string, field: 'originalText' | 'normalizedExpression', value: string) => {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next = { ...s, [field]: value };
        // Keep normalized text synced when user edits original text unless manually diverged
        if (field === 'originalText') {
          next.normalizedExpression = value;
          next.confidence = 1; // Student confirmed this line
        }
        return next;
      })
    );
  };

  const addStep = () => {
    const num = steps.length + 1;
    setSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}-${num}`,
        originalText: '',
        normalizedExpression: '',
        confidence: 1,
      },
    ]);
  };

  const removeStep = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSteps = steps
      .filter((s) => s.originalText.trim().length > 0)
      .map((s) => ({
        ...s,
        originalText: s.originalText.trim(),
        normalizedExpression: (s.normalizedExpression || s.originalText).trim(),
      }));
    if (!problemText.trim() || cleanedSteps.length === 0) return;

    onConfirmAndMark(
      {
        originalText: problemText.trim(),
        normalizedExpression: (problemNorm || problemText).trim(),
        variable: initialProblem.variable,
        taskType: initialProblem.taskType,
      },
      cleanedSteps
    );
  };

  return (
    <section className="max-w-[68rem] mx-auto pt-4 pb-16">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="hand text-[1.4rem] text-pen">step 2 of 4</p>
          <h1 className="display-heading text-[2.2rem] sm:text-[3rem] leading-[1.02] text-ink">
            Check what Marksmith read
          </h1>
          <p className="text-soft mt-2 max-w-[40rem]">
            Fix any misread sign, number, bracket, or missing line before marking. We never confidently grade ambiguous handwriting.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="text-[0.94rem] text-soft hover:text-ink underline underline-offset-4 cursor-pointer"
        >
          ← Back
        </button>
      </div>

      {isExtracting && (
        <div className="paper-sheet p-10 text-center space-y-3">
          <div className="masking-tape" aria-hidden="true" />
          <p className="hand text-[1.8rem] text-pen">reading your handwriting…</p>
          <p className="text-soft text-[0.95rem]">
            Extracting question, steps, bounding boxes, and confidence scores via Gemini on the server.
          </p>
        </div>
      )}

      {!isExtracting && (
        <form onSubmit={handleSubmit} className="grid gap-7 desk:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start">
          {/* Original page preview */}
          <div className="index-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[0.78rem] font-semibold uppercase tracking-[0.08em] text-soft">
                Your page
              </span>
              {imageDataUrl ? (
                <span className="text-[0.78rem] text-soft">Reference while reviewing</span>
              ) : (
                <span className="text-[0.78rem] text-soft">Manual entry mode</span>
              )}
            </div>

            {imageDataUrl ? (
              <img
                src={imageDataUrl}
                alt="Your cropped math page"
                className="w-full max-h-[34rem] object-contain rounded border border-border bg-desk"
              />
            ) : (
              <div className="paper-sheet p-6 text-center text-soft text-[0.92rem]">
                <p className="hand text-[1.5rem] text-pen mb-1">No photo attached</p>
                <p>Type your question and each working line on the right, and Marksmith’s math engine will check every step.</p>
              </div>
            )}
          </div>

          {/* Editable transcription sheet */}
          <div className="space-y-4">
            {extractionError && (
              <div className="p-4 border border-uncertain/60 bg-uncertain/12 rounded flex items-start gap-3 text-[0.9rem]">
                <AlertTriangle className="w-5 h-5 text-[#9A6E16] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-ink">Automatic reading unavailable</p>
                  <p className="text-ink/85 mt-0.5">{extractionError}</p>
                </div>
              </div>
            )}

            {needsReview && !extractionError && (
              <div className="p-3.5 border border-uncertain/60 bg-uncertain/12 rounded flex items-start gap-2.5 text-[0.88rem]">
                <AlertTriangle className="w-4 h-4 text-[#9A6E16] shrink-0 mt-0.5" />
                <p className="text-ink">
                  <strong>Please review carefully:</strong>{' '}
                  {reviewReason || 'One or more lines have uncertain handwriting confidence.'}
                </p>
              </div>
            )}

            <div className="paper-sheet p-6 space-y-5">
              <div className="masking-tape" aria-hidden="true" />

              <div>
                <label htmlFor="review-problem" className="block text-[0.82rem] font-semibold uppercase tracking-[0.08em] text-soft mb-1.5">
                  Question
                </label>
                <input
                  id="review-problem"
                  type="text"
                  value={problemText}
                  onChange={(e) => {
                    setProblemText(e.target.value);
                    setProblemNorm(e.target.value);
                  }}
                  placeholder="e.g. Solve 3(x - 2) = 12"
                  className="type w-full px-3.5 py-2.5 text-[1rem] bg-paper border-2 border-border rounded-[10px_13px_11px_12px] focus:outline-none focus:border-ink"
                  required
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[0.82rem] font-semibold uppercase tracking-[0.08em] text-soft">
                    Your written steps ({steps.length})
                  </span>
                  <button
                    type="button"
                    onClick={addStep}
                    className="inline-flex items-center gap-1 text-[0.84rem] font-semibold text-ink underline decoration-pen underline-offset-4 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add step
                  </button>
                </div>

                {steps.map((step, idx) => {
                  const lowConf = step.confidence < 0.72;
                  return (
                    <div
                      key={step.id}
                      className={`p-3 rounded border transition-colors ${
                        lowConf
                          ? 'border-uncertain bg-uncertain/10'
                          : 'border-border bg-paper'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[0.8rem] font-semibold text-soft">
                          Step {idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          {lowConf ? (
                            <span className="inline-flex items-center gap-1 text-[0.76rem] font-semibold text-[#9A6E16]">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Needs review ({Math.round(step.confidence * 100)}%)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[0.76rem] font-medium text-correct">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {Math.round(step.confidence * 100)}% confident
                            </span>
                          )}
                          {steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeStep(step.id)}
                              aria-label={`Remove step ${idx + 1}`}
                              className="text-soft hover:text-pen p-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={step.originalText}
                        onChange={(e) => updateStep(step.id, 'originalText', e.target.value)}
                        placeholder={`e.g. ${idx === 0 ? '3x - 6 = 12' : idx === 1 ? '3x = 12 - 6' : 'x = 2'}`}
                        className="type w-full px-3 py-2 text-[0.98rem] bg-desk/50 border border-border rounded focus:outline-none focus:border-ink"
                        required
                      />
                      {step.note && (
                        <p className="text-[0.78rem] text-[#9A6E16] mt-1">{step.note}</p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="hand text-[1.28rem] text-soft">
                  confirm lines before marking
                </span>
                <button
                  type="submit"
                  disabled={isMarking || !problemText.trim() || steps.every((s) => !s.originalText.trim())}
                  className="btn-ink px-6 py-3 text-[1rem] w-full sm:w-auto"
                >
                  {isMarking ? 'Checking math…' : 'Mark my working'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
