import { useState } from 'react';
import {
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import type {
  AssessmentRubric,
  CapturedPage,
  ExtractedItem,
} from '../types';

interface AssessmentReviewProps {
  pages: CapturedPage[];
  questionText: string;
  items: ExtractedItem[];
  rubric: AssessmentRubric;
  needsReview: boolean;
  reviewReason?: string;
  extractionError?: string | null;
  isExtracting: boolean;
  isEvaluating: boolean;
  onChangeQuestion: (text: string) => void;
  onChangeItems: (items: ExtractedItem[]) => void;
  onChangeRubric: (rubric: AssessmentRubric) => void;
  onEvaluate: () => void;
  onRetryExtraction?: () => void;
  onBack: () => void;
}

export function AssessmentReview({
  pages,
  questionText,
  items,
  rubric,
  needsReview,
  reviewReason,
  extractionError,
  isExtracting,
  isEvaluating,
  onChangeQuestion,
  onChangeItems,
  onChangeRubric,
  onEvaluate,
  onRetryExtraction,
  onBack,
}: AssessmentReviewProps) {
  const [activePageIdx, setActivePageIdx] = useState(0);

  const updateItem = (id: string, patch: Partial<ExtractedItem>) => {
    onChangeItems(
      items.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (patch.originalText !== undefined) {
          next.normalizedExpression = patch.originalText;
          next.confidence = 1;
        }
        return next;
      })
    );
  };

  const addItem = () => {
    const pageNum = pages[activePageIdx]?.pageNumber || 1;
    onChangeItems([
      ...items,
      {
        id: `item-${Date.now()}`,
        pageNumber: pageNum,
        originalText: '',
        normalizedExpression: '',
        confidence: 1,
        kind: 'text_paragraph',
      },
    ]);
  };

  const removeItem = (id: string) => {
    onChangeItems(items.filter((it) => it.id !== id));
  };

  const updateCriterion = (id: string, description: string) => {
    onChangeRubric({
      ...rubric,
      criteria: rubric.criteria.map((c) => (c.id === id ? { ...c, description } : c)),
    });
  };

  const removeCriterion = (id: string) => {
    if (rubric.criteria.length <= 1) return;
    onChangeRubric({
      ...rubric,
      criteria: rubric.criteria.filter((c) => c.id !== id),
    });
  };

  const addCriterion = () => {
    onChangeRubric({
      ...rubric,
      criteria: [
        ...rubric.criteria,
        {
          id: `custom-${Date.now()}`,
          label: 'Additional criterion',
          description: 'Describe what should be checked for this criterion.',
          weightLabel: 'Custom',
          source: rubric.source,
        },
      ],
    });
  };

  const validItemsCount = items.filter((i) => i.originalText.trim().length > 0).length;

  return (
    <section className="studio-fade max-w-[76rem] mx-auto pt-8 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <span className="mono text-[0.74rem] uppercase tracking-[0.12em] text-olive">
          Edit extracted work
        </span>
        <button
          type="button"
          onClick={onBack}
          className="text-[0.88rem] text-olive hover:text-ink underline underline-offset-4 cursor-pointer bg-transparent border-0 p-0"
        >
          ← Back
        </button>
      </div>

      {isExtracting ? (
        <div className="studio-sheet p-12 text-center space-y-2">
          <p className="editorial text-[1.7rem] text-ink">
            Reading and marking {pages.length} {pages.length === 1 ? 'page' : 'pages'}…
          </p>
        </div>
      ) : (
        <div className="grid gap-6 desk:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)] items-start">
          {/* Original page viewer */}
          <div className="studio-panel p-4 space-y-3 desk:sticky desk:top-20">
            <div className="flex items-center justify-between gap-2">
              <span className="mono text-[0.72rem] uppercase tracking-[0.09em] text-olive">
                Original pages ({pages.length})
              </span>
              {pages.length > 1 && (
                <div className="flex gap-1">
                  {pages.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActivePageIdx(idx)}
                      className={`px-2 py-0.5 rounded text-[0.74rem] mono cursor-pointer border ${
                        idx === activePageIdx
                          ? 'bg-ink text-surface border-ink'
                          : 'bg-paper text-ink border-border'
                      }`}
                    >
                      P{p.pageNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {pages[activePageIdx] ? (
              <img
                src={pages[activePageIdx].croppedDataUrl}
                alt={`Original page ${pages[activePageIdx].pageNumber}`}
                className="w-full max-h-[34rem] object-contain rounded border border-border bg-paper"
              />
            ) : (
              <div className="p-8 rounded border border-dashed border-border text-center bg-paper">
                <p className="font-semibold text-ink text-[0.92rem]">Direct text / equation entry</p>
                <p className="text-[0.82rem] text-olive mt-1">
                  No photographs attached. Enter each step, paragraph, or code block on the right.
                </p>
              </div>
            )}
          </div>

          {/* Right: Content & Rubric tabs */}
          <div className="space-y-4">
            {extractionError && (
              <div className="p-3.5 rounded border border-amber/60 bg-amber/12 flex items-start justify-between gap-3 text-[0.88rem]">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#8B651D] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-ink">Automatic extraction unavailable</p>
                    <p className="text-ink/85 mt-0.5">{extractionError}</p>
                  </div>
                </div>
                {onRetryExtraction && pages.length > 0 && (
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={onRetryExtraction}
                    className="ms-btn-secondary px-3 py-1.5 text-[0.8rem] shrink-0"
                  >
                    {isExtracting ? 'Reading…' : 'Retry'}
                  </button>
                )}
              </div>
            )}

            {needsReview && !extractionError && (
              <div className="p-3.5 rounded border border-amber/60 bg-amber/12 flex items-start gap-2.5 text-[0.88rem]">
                <AlertTriangle className="w-4 h-4 text-[#8B651D] shrink-0 mt-0.5" />
                <p>
                  <strong>Review required:</strong>{' '}
                  {reviewReason || 'One or more extracted lines had low handwriting confidence.'}
                </p>
              </div>
            )}

            <div className="studio-sheet p-5 sm:p-6 space-y-5">
              <div className="tape" aria-hidden="true" />
                <div>
                  <label htmlFor="review-q" className="block mono text-[0.7rem] uppercase tracking-[0.09em] text-olive mb-1.5">
                    Question / assessment instructions
                  </label>
                  <textarea
                    id="review-q"
                    rows={2}
                    value={questionText}
                    onChange={(e) => onChangeQuestion(e.target.value)}
                    className="w-full px-3 py-2 bg-paper border border-border rounded text-[0.94rem] focus:outline-none focus:border-ink"
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="mono text-[0.7rem] uppercase tracking-[0.09em] text-olive">
                      Extracted lines, paragraphs, equations or code
                    </span>
                    <button
                      type="button"
                      onClick={addItem}
                      className="inline-flex items-center gap-1 text-[0.82rem] font-semibold text-ink hover:opacity-75 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add item
                    </button>
                  </div>

                  {items.map((item, idx) => {
                    const lowConf = item.confidence < 0.72;
                    return (
                      <div
                        key={item.id}
                        className={`p-3.5 rounded border space-y-2 ${
                          lowConf ? 'border-amber bg-amber/10' : 'border-border bg-paper/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.76rem]">
                          <div className="flex items-center gap-2">
                            <span className="mono font-medium text-ink">
                              P{item.pageNumber} · #{idx + 1}
                            </span>
                            <select
                              value={item.kind || 'text_paragraph'}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  kind: e.target.value as ExtractedItem['kind'],
                                })
                              }
                              className="px-2 py-0.5 bg-surface border border-border rounded text-[0.72rem] text-ink"
                            >
                              <option value="math_step">Math step</option>
                              <option value="equation">Equation</option>
                              <option value="text_paragraph">Written explanation</option>
                              <option value="code_block">Code / pseudocode</option>
                              <option value="diagram_note">Diagram note</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-2">
                            {lowConf ? (
                              <span className="text-[#8B651D] font-semibold inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Needs review ({Math.round(item.confidence * 100)}%)
                              </span>
                            ) : (
                              <span className="text-green inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                {Math.round(item.confidence * 100)}%
                              </span>
                            )}
                            {items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeItem(item.id)}
                                aria-label={`Remove item ${idx + 1}`}
                                className="text-olive hover:text-red cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <textarea
                          rows={item.kind === 'text_paragraph' || item.kind === 'code_block' ? 3 : 2}
                          value={item.originalText}
                          onChange={(e) => updateItem(item.id, { originalText: e.target.value })}
                          placeholder="Write or correct this exact line, equation, paragraph, or code block…"
                          className={`w-full px-3 py-2 bg-surface border border-border rounded text-[0.9rem] focus:outline-none focus:border-ink ${
                            item.kind === 'math_step' || item.kind === 'equation' || item.kind === 'code_block'
                              ? 'mono'
                              : ''
                          }`}
                        />
                        {item.note && (
                          <p className="text-[0.76rem] text-[#8B651D]">{item.note}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isEvaluating || validItemsCount === 0 || !questionText.trim()}
                onClick={onEvaluate}
                className="ms-btn-primary px-6 py-3"
              >
                {isEvaluating ? 'Evaluating work…' : 'Mark my work'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
