import { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Sparkles,
  ShieldAlert,
  Mic,
  Send,
  Printer,
  Share2,
  Check,
} from 'lucide-react';
import {
  checkMathCorrection,
  checkWrittenRevision,
  requestTutorHint,
  startTutorSession,
} from '../lib/api';
import type {
  AcademicAssessmentResult,
  AcademicFinding,
  AppliedRevision,
  CapturedPage,
  VerificationStatus,
} from '../types';

interface AcademicWorkspaceProps {
  pages: CapturedPage[];
  assessment: AcademicAssessmentResult;
  appliedRevisions: AppliedRevision[];
  disclosureText: string;
  onApplyRevision: (rev: AppliedRevision) => void;
  onEditSubmission: () => void;
  onStartNew: () => void;
}

function sourceBadge(source: VerificationStatus) {
  switch (source) {
    case 'deterministic_verified':
      return {
        label: 'Verified check',
        cls: 'text-green bg-green/10 border-green/35',
        icon: 'check' as const,
      };
    case 'ai_suggestion':
      return {
        label: 'AI suggestion',
        cls: 'text-[#8B651D] bg-amber/14 border-amber/40',
        icon: 'spark' as const,
      };
    case 'rubric_check':
      return {
        label: 'Rubric check',
        cls: 'text-olive bg-paper border-border',
        icon: 'help' as const,
      };
    default:
      return {
        label: 'Cannot verify reliably',
        cls: 'text-[#8B651D] bg-amber/16 border-amber/45',
        icon: 'help' as const,
      };
  }
}

export function AcademicWorkspace({
  pages,
  assessment,
  appliedRevisions,
  disclosureText,
  onApplyRevision,
  onEditSubmission,
  onStartNew,
}: AcademicWorkspaceProps) {
  const [selectedFindingId, setSelectedFindingId] = useState<string>(
    assessment.summary.firstIssueId || assessment.findings[0]?.id || ''
  );
  const [activePageNumber, setActivePageNumber] = useState<number>(
    pages[0]?.pageNumber || 1
  );
  const [mobilePane, setMobilePane] = useState<'paper' | 'context' | 'learn'>('paper');

  // Tutor state (Urdu & English)
  const [language, setLanguage] = useState<'urdu' | 'english'>('urdu');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [tutorActive, setTutorActive] = useState(false);
  const [tutorStatusNote, setTutorStatusNote] = useState<string | null>(null);
  const [tutorTurns, setTutorTurns] = useState<Array<{ role: 'tutor' | 'student'; text: string }>>([]);
  const [studentReply, setStudentReply] = useState('');
  const [loadingTutor, setLoadingTutor] = useState(false);

  // Correction / revision state
  const [revisionInput, setRevisionInput] = useState('');
  const [checkingRev, setCheckingRev] = useState(false);
  const [revFeedback, setRevFeedback] = useState<{
    ok: boolean;
    message: string;
    secondary?: string;
    sourceLabel: string;
  } | null>(null);

  const [copiedSummary, setCopiedSummary] = useState(false);

  const selectedFinding: AcademicFinding | undefined =
    assessment.findings.find((f) => f.id === selectedFindingId) || assessment.findings[0];

  const getRevision = (id: string) => appliedRevisions.find((r) => r.findingId === id);

  const activePage = pages.find((p) => p.pageNumber === activePageNumber) || pages[0] || null;
  const pageFindings = activePage
    ? assessment.findings.filter((f) => f.pageNumber === activePage.pageNumber)
    : assessment.findings;

  const isSelectedMathVerified =
    selectedFinding?.verificationSource === 'deterministic_verified' &&
    selectedFinding?.verdict === 'incorrect';

  const getPreviousVerifiedMath = (finding: AcademicFinding): string => {
    for (let i = finding.index - 1; i >= 0; i--) {
      const prev = assessment.findings[i];
      const rev = getRevision(prev.id);
      if (rev) return rev.revisedText;
      if (prev.verdict === 'correct') return prev.normalizedExpression || prev.originalText;
    }
    return assessment.questionText;
  };

  const handleOpenTutor = async (mode: 'voice' | 'text') => {
    if (!selectedFinding) return;
    setLoadingTutor(true);
    setTutorStatusNote(null);
    try {
      const s = await startTutorSession({
        consentAccepted,
        mode,
        language,
        academicLevel: assessment.academicLevel.id,
        subjectLabel: assessment.subject.label,
        problemText: assessment.questionText,
        verifiedSteps: assessment.findings
          .filter((f) => f.verdict === 'correct' || Boolean(getRevision(f.id)))
          .map((f) => getRevision(f.id)?.revisedText || f.originalText),
        incorrectStep: selectedFinding.originalText,
        mathematicalRule: selectedFinding.criterionLabel,
        correctionDirection: selectedFinding.correctionDirection,
        errorType: selectedFinding.errorType,
      });
      setTutorActive(true);
      if (s.unavailableReason) setTutorStatusNote(`${s.message} (${s.unavailableReason})`);
      else setTutorStatusNote(null);
      setTutorTurns([
        {
          role: 'tutor',
          text: language === 'english' ? s.openingPrompt : s.openingPromptUrdu,
        },
      ]);
    } catch (err) {
      setTutorStatusNote(err instanceof Error ? err.message : 'Tutor unavailable.');
    } finally {
      setLoadingTutor(false);
    }
  };

  const handleSendTutorReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFinding || !studentReply.trim()) return;
    const msg = studentReply.trim();
    setStudentReply('');
    const nextTurns = [...tutorTurns, { role: 'student' as const, text: msg }];
    setTutorTurns(nextTurns);
    setLoadingTutor(true);
    try {
      const hint = await requestTutorHint({
        language,
        academicLevel: assessment.academicLevel.id,
        subjectLabel: assessment.subject.label,
        problemText: assessment.questionText,
        verifiedSteps: [],
        incorrectStep: selectedFinding.originalText,
        mathematicalRule: selectedFinding.criterionLabel,
        correctionDirection: selectedFinding.correctionDirection,
        errorType: selectedFinding.errorType,
        studentMessage: msg,
        turnNumber: Math.max(1, nextTurns.filter((t) => t.role === 'student').length),
        history: nextTurns,
      });
      setTutorTurns((prev) => [
        ...prev,
        {
          role: 'tutor',
          text: `${language === 'english' ? hint.reply : hint.replyUrdu} ${
            language === 'english' ? hint.nextQuestion : hint.nextQuestionUrdu
          }`.trim(),
        },
      ]);
    } catch (err) {
      setTutorTurns((prev) => [
        ...prev,
        { role: 'tutor', text: err instanceof Error ? err.message : 'Could not fetch hint.' },
      ]);
    } finally {
      setLoadingTutor(false);
    }
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFinding || !revisionInput.trim()) return;
    setCheckingRev(true);
    setRevFeedback(null);
    try {
      if (isSelectedMathVerified) {
        const res = await checkMathCorrection({
          problem: {
            originalText: assessment.questionText,
            normalizedExpression: assessment.questionText,
          },
          previousVerifiedExpression: getPreviousVerifiedMath(selectedFinding),
          originalIncorrectExpression: selectedFinding.normalizedExpression || selectedFinding.originalText,
          proposedExpression: revisionInput,
          stepId: selectedFinding.id,
        });
        setRevFeedback({
          ok: res.isCorrect,
          message: res.explanation,
          secondary: language === 'urdu' ? res.hintUrdu : res.hint,
          sourceLabel: 'Deterministic verification',
        });
        if (res.isCorrect) {
          onApplyRevision({
            findingId: selectedFinding.id,
            originalText: selectedFinding.originalText,
            revisedText: revisionInput.trim(),
            feedback: res.explanation,
            source: 'deterministic_verified',
            timestamp: Date.now(),
          });
          setRevisionInput('');
        }
      } else {
        const res = await checkWrittenRevision({
          academicLevel: assessment.academicLevel.id,
          subject: assessment.subject.id,
          assessmentType: assessment.assessmentType.id,
          questionText: assessment.questionText,
          criterionLabel: selectedFinding.criterionLabel,
          originalText: selectedFinding.originalText,
          revisedText: revisionInput,
          previousIssue: selectedFinding.explanation,
        });
        setRevFeedback({
          ok: res.improved,
          message: res.feedbackEnglish,
          secondary: res.feedbackUrdu,
          sourceLabel: 'Rubric check (not final exam grade)',
        });
        if (res.improved) {
          onApplyRevision({
            findingId: selectedFinding.id,
            originalText: selectedFinding.originalText,
            revisedText: revisionInput.trim(),
            feedback: res.feedbackEnglish,
            source: 'rubric_check',
            timestamp: Date.now(),
          });
          setRevisionInput('');
        }
      }
    } catch (err) {
      setRevFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to evaluate revision.',
        sourceLabel: 'Error',
      });
    } finally {
      setCheckingRev(false);
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `Marksmith — ${assessment.academicLevel.label} | ${assessment.subject.label} | ${assessment.assessmentType.label}`,
      `Question: ${assessment.questionText}`,
      assessment.summary.summaryLine,
      `Rubric: ${assessment.rubric.source === 'official' ? 'Instructor-supplied' : 'AI-generated proposed framework'}`,
      assessment.missingPoints.length
        ? `Missing / weak points:\n${assessment.missingPoints.map((m) => `- ${m}`).join('\n')}`
        : '',
      appliedRevisions.length
        ? `Revisions completed: ${appliedRevisions.length}`
        : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <section className="studio-fade max-w-[82rem] mx-auto pt-6 pb-20 space-y-6">
      {/* Studio top meta bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 mono text-[0.72rem] uppercase tracking-[0.09em] text-olive">
            <span>{assessment.academicLevel.label}</span>
            <span>·</span>
            <span>{assessment.subject.label}</span>
            <span>·</span>
            <span>{assessment.assessmentType.label}</span>
            <span>·</span>
            <span>{assessment.engineTrace.pagesAnalyzed} page(s)</span>
          </div>
          <h1 className="editorial text-[1.75rem] sm:text-[2.25rem] text-ink leading-tight max-w-[52rem]">
            {assessment.questionText}
          </h1>
          <p className="text-[0.9rem] text-olive">{assessment.summary.summaryLine}</p>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <button type="button" onClick={onEditSubmission} className="ms-btn-secondary px-3.5 py-2 text-[0.84rem]">
            Edit submission
          </button>
          <button type="button" onClick={() => window.print()} className="ms-btn-secondary px-3.5 py-2 text-[0.84rem]">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button type="button" onClick={handleCopySummary} className="ms-btn-secondary px-3.5 py-2 text-[0.84rem]">
            {copiedSummary ? <Check className="w-3.5 h-3.5 text-green" /> : <Share2 className="w-3.5 h-3.5" />}
            {copiedSummary ? 'Copied' : 'Copy summary'}
          </button>
        </div>
      </div>

      {/* Transparent disclaimer bar */}
      <div className="px-4 py-2.5 rounded border border-border bg-surface text-[0.8rem] text-olive flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-ink">
            {assessment.rubric.source === 'official' ? 'Official rubric:' : 'AI-generated rubric:'}
          </strong>{' '}
          {assessment.summary.disclaimer}
        </span>
        <span className="mono text-[0.72rem] shrink-0">
          {assessment.engineTrace.usedDeterministicMath ? 'Math verified by code' : 'Rubric-based mode'}
        </span>
      </div>

      {/* Mobile pane switcher */}
      <div className="no-print flex desk:hidden gap-1.5 border-b border-border pb-2">
        {[
          { id: 'paper', label: '1. Paper' },
          { id: 'context', label: '2. Rubric & evidence' },
          { id: 'learn', label: '3. Revise & tutor' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobilePane(t.id as 'paper' | 'context' | 'learn')}
            className={`flex-1 py-2 rounded text-[0.82rem] font-semibold cursor-pointer ${
              mobilePane === t.id ? 'bg-ink text-surface' : 'bg-surface border border-border text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* THREE-PART ACADEMIC MARKING STUDIO WORKSPACE */}
      <div className="grid gap-5 desk:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)_minmax(0,0.95fr)] items-start">
        {/* PART 1: MAIN AREA — Original student paper + inline bracket annotations */}
        <div className={`${mobilePane === 'paper' ? 'block' : 'hidden'} desk:block space-y-4`}>
          {activePage && (
            <div className="studio-panel p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="mono text-[0.7rem] uppercase tracking-[0.09em] text-olive">
                  Original paper · Page {activePage.pageNumber}
                </span>
                {pages.length > 1 && (
                  <div className="flex gap-1">
                    {pages.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setActivePageNumber(p.pageNumber)}
                        className={`px-2 py-0.5 rounded text-[0.72rem] mono cursor-pointer border ${
                          p.pageNumber === activePage.pageNumber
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

              <div className="relative rounded border border-border bg-paper overflow-hidden marking-cursor">
                <img
                  src={activePage.croppedDataUrl}
                  alt={`Submitted page ${activePage.pageNumber}`}
                  className="block w-full h-auto"
                />
                {pageFindings.map((f) => {
                  if (!f.boundingBox) return null;
                  const rev = getRevision(f.id);
                  const active = f.id === selectedFinding?.id;
                  const color =
                    rev || f.verdict === 'correct'
                      ? 'border-green bg-green/12'
                      : f.verdict === 'incorrect'
                      ? 'border-red bg-red/14'
                      : 'border-amber bg-amber/16';
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setSelectedFindingId(f.id);
                        setTutorActive(false);
                        setMobilePane('context');
                      }}
                      style={{
                        left: `${f.boundingBox.x * 100}%`,
                        top: `${f.boundingBox.y * 100}%`,
                        width: `${f.boundingBox.width * 100}%`,
                        height: `${f.boundingBox.height * 100}%`,
                      }}
                      className={`absolute border-2 rounded-sm transition-all cursor-pointer ${color} ${
                        active ? 'ring-2 ring-ink ring-offset-1' : ''
                      }`}
                      aria-label={`Select finding ${f.index + 1}`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Annotated structured lines */}
          <div className="studio-sheet p-4 sm:p-5 space-y-2.5">
            <div className="tape" aria-hidden="true" />
            <p className="mono text-[0.7rem] uppercase tracking-[0.09em] text-olive pb-2 border-b border-border">
              Annotated submission lines ({assessment.findings.length})
            </p>
            {assessment.findings.map((f) => {
              const rev = getRevision(f.id);
              const badge = sourceBadge(rev ? rev.source : f.verificationSource);
              const active = f.id === selectedFinding?.id;
              const cls =
                rev || f.verdict === 'correct'
                  ? 'ms-mark-correct'
                  : f.verdict === 'incorrect'
                  ? 'ms-mark-incorrect'
                  : 'ms-mark-uncertain';

              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSelectedFindingId(f.id);
                    setTutorActive(false);
                    setRevFeedback(null);
                  }}
                  className={`w-full text-left py-2.5 pr-3 rounded-r ms-mark-line ${cls} cursor-pointer ${
                    active ? 'ring-1 ring-ink/40' : 'hover:bg-paper/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="mono text-[0.68rem] text-olive">
                      P{f.pageNumber} · #{f.index + 1}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[0.66rem] font-semibold ${badge.cls}`}
                    >
                      {badge.icon === 'spark' && <Sparkles className="w-2.5 h-2.5" />}
                      {rev ? 'Revised' : badge.label}
                    </span>
                  </div>
                  <p className="text-[0.88rem] text-ink leading-snug break-words">
                    {rev ? rev.revisedText : f.originalText}
                  </p>
                  {rev && (
                    <p className="text-[0.74rem] text-olive line-through mt-1">
                      Original: {f.originalText}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* PART 2: CONTEXT PANEL — Selected finding, evidence, rubric & missing points */}
        <div className={`${mobilePane === 'context' ? 'block' : 'hidden'} desk:block space-y-4`}>
          {selectedFinding && (
            <div className="studio-sheet p-5 space-y-4">
              <div className="space-y-1.5 border-b border-border pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="mono text-[0.7rem] uppercase tracking-[0.09em] text-olive">
                    Selected item #{selectedFinding.index + 1}
                  </span>
                  {(() => {
                    const b = sourceBadge(selectedFinding.verificationSource);
                    return (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[0.68rem] font-semibold ${b.cls}`}>
                        {b.icon === 'spark' && <Sparkles className="w-2.5 h-2.5" />}
                        {b.label}
                      </span>
                    );
                  })()}
                </div>
                <h2 className="font-bold text-[1.02rem] text-ink leading-snug">
                  {selectedFinding.title}
                </h2>
                <p className="text-[0.8rem] text-olive">{selectedFinding.criterionLabel}</p>
              </div>

              <div className="space-y-3 text-[0.88rem]">
                <p className="text-ink/90 leading-relaxed">{selectedFinding.explanation}</p>

                {selectedFinding.evidenceQuote && (
                  <div className="p-3 rounded bg-paper border border-border">
                    <span className="block mono text-[0.66rem] uppercase tracking-[0.09em] text-olive mb-0.5">
                      Evidence from your paper
                    </span>
                    <p className="mono text-[0.8rem] text-ink break-words">
                      “{selectedFinding.evidenceQuote}”
                    </p>
                  </div>
                )}

                <div>
                  <span className="block mono text-[0.66rem] uppercase tracking-[0.09em] text-olive mb-0.5">
                    Direction to strengthen
                  </span>
                  <p className="text-ink/90 text-[0.85rem]">{selectedFinding.correctionDirection}</p>
                </div>
              </div>
            </div>
          )}

          {/* Rubric checklist */}
          <div className="studio-panel p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-[0.94rem] text-ink">
                Assessment rubric
              </h3>
              <span className="mono text-[0.66rem] uppercase text-olive">
                {assessment.rubric.source === 'official' ? 'Official' : 'AI-proposed'}
              </span>
            </div>

            <ul className="divide-y divide-border">
              {assessment.criterionEvaluations.map((c) => (
                <li key={c.criterionId} className="py-2.5 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[0.84rem] font-semibold text-ink leading-snug">
                      {c.label}
                    </span>
                    {c.status === 'strong' && <CheckCircle2 className="w-4 h-4 text-green shrink-0 mt-0.5" />}
                    {c.status === 'missing' && <AlertCircle className="w-4 h-4 text-red shrink-0 mt-0.5" />}
                    {(c.status === 'partial' || c.status === 'needs_review') && (
                      <HelpCircle className="w-4 h-4 text-[#8B651D] shrink-0 mt-0.5" />
                    )}
                  </div>
                  <p className="text-[0.78rem] text-olive leading-snug">{c.findingNote}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* Missing points */}
          {assessment.missingPoints.length > 0 && (
            <div className="studio-panel p-5 space-y-2">
              <h3 className="font-bold text-[0.9rem] text-red">Missing or weak points</h3>
              <ul className="space-y-1.5 text-[0.82rem] text-ink/90 list-disc list-inside">
                {assessment.missingPoints.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* PART 3: LEARNING AREA — Correction / revision + Urdu/English teacher */}
        <div className={`${mobilePane === 'learn' ? 'block' : 'hidden'} desk:block space-y-4`}>
          <div className="studio-sheet p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <p className="mono text-[0.68rem] uppercase tracking-[0.09em] text-olive">
                  Guided learning
                </p>
                <h2 className="font-bold text-[0.98rem] text-ink">
                  Revise & ask the teacher
                </h2>
              </div>
              <div className="flex rounded border border-border overflow-hidden text-[0.74rem]">
                <button
                  type="button"
                  onClick={() => {
                    setLanguage('urdu');
                    setTutorActive(false);
                  }}
                  className={`px-2.5 py-1 cursor-pointer ${
                    language === 'urdu' ? 'bg-ink text-surface' : 'bg-paper text-ink'
                  }`}
                >
                  Urdu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLanguage('english');
                    setTutorActive(false);
                  }}
                  className={`px-2.5 py-1 cursor-pointer ${
                    language === 'english' ? 'bg-ink text-surface' : 'bg-paper text-ink'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            {selectedFinding && !tutorActive && (
              <div className="space-y-3">
                <div className="p-3 rounded bg-paper border border-border text-[0.78rem] text-olive flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#8B651D] shrink-0 mt-0.5" />
                  <p>{disclosureText}</p>
                </div>

                <label className="flex items-start gap-2 text-[0.78rem] text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 accent-ink"
                  />
                  <span>
                    I understand live NEU beta voice may record and review conversations under NEU’s terms.
                  </span>
                </label>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={loadingTutor}
                    onClick={() => void handleOpenTutor('text')}
                    className="ms-btn-primary py-2.5 px-4 text-[0.86rem] w-full"
                  >
                    {loadingTutor
                      ? 'Opening…'
                      : `Open typed ${language === 'urdu' ? 'Urdu' : 'English'} tutor`}
                  </button>
                  <button
                    type="button"
                    disabled={!consentAccepted || loadingTutor}
                    onClick={() => void handleOpenTutor('voice')}
                    className="ms-btn-secondary py-2 px-4 text-[0.82rem] w-full"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Start NEU urdu-realtime-1 (beta)
                  </button>
                </div>
              </div>
            )}

            {tutorActive && (
              <div className="space-y-3">
                {tutorStatusNote && (
                  <div className="p-2.5 rounded bg-amber/12 border border-amber/40 text-[0.76rem] text-ink">
                    {tutorStatusNote}
                  </div>
                )}

                <div className="space-y-2 max-h-[13rem] overflow-y-auto pr-1">
                  {tutorTurns.map((t, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded text-[0.83rem] leading-snug ${
                        t.role === 'tutor'
                          ? 'bg-paper border border-border text-ink'
                          : 'bg-ink text-surface ml-5'
                      }`}
                    >
                      <span className="block mono text-[0.64rem] uppercase opacity-70 mb-0.5">
                        {t.role === 'tutor'
                          ? language === 'urdu'
                            ? 'Teacher · Urdu'
                            : 'Teacher · English'
                          : 'You'}
                      </span>
                      {t.text}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSendTutorReply} className="flex gap-2">
                  <input
                    type="text"
                    value={studentReply}
                    onChange={(e) => setStudentReply(e.target.value)}
                    placeholder={
                      language === 'urdu' ? 'Apna sawal ya soch likho…' : 'Ask or explain your reasoning…'
                    }
                    className="flex-1 min-w-0 px-3 py-2 bg-paper border border-border rounded text-[0.84rem] focus:outline-none focus:border-ink"
                  />
                  <button
                    type="submit"
                    disabled={loadingTutor || !studentReply.trim()}
                    className="ms-btn-secondary px-3 py-2"
                    aria-label="Send reply"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}

            {/* Revision / correction box */}
            {selectedFinding && (
              <form onSubmit={handleSubmitRevision} className="pt-4 border-t border-border space-y-2.5">
                <label htmlFor="workspace-revision" className="block font-semibold text-[0.84rem] text-ink">
                  {isSelectedMathVerified
                    ? 'Propose corrected mathematical step'
                    : 'Submit your revised explanation or answer'}
                </label>
                <textarea
                  id="workspace-revision"
                  rows={isSelectedMathVerified ? 2 : 4}
                  value={revisionInput}
                  onChange={(e) => setRevisionInput(e.target.value)}
                  placeholder={
                    isSelectedMathVerified
                      ? 'Enter the corrected line to verify deterministically…'
                      : 'Strengthen your reasoning, add missing units, assumptions, edge cases, or limitations…'
                  }
                  className={`w-full px-3 py-2 bg-paper border border-border rounded text-[0.86rem] focus:outline-none focus:border-ink ${
                    isSelectedMathVerified ? 'mono' : ''
                  }`}
                />
                <button
                  type="submit"
                  disabled={checkingRev || !revisionInput.trim()}
                  className="ms-btn-primary px-4 py-2 text-[0.84rem] w-full"
                >
                  {checkingRev
                    ? 'Checking…'
                    : isSelectedMathVerified
                    ? 'Verify correction'
                    : 'Re-evaluate revision'}
                </button>

                {revFeedback && (
                  <div
                    className={`p-3 rounded border text-[0.8rem] space-y-1 ${
                      revFeedback.ok
                        ? 'bg-green/10 border-green/35 text-ink'
                        : 'bg-red/8 border-red/30 text-ink'
                    }`}
                  >
                    <span className="block mono text-[0.66rem] uppercase text-olive">
                      {revFeedback.sourceLabel}
                    </span>
                    <p className="font-medium">{revFeedback.message}</p>
                    {revFeedback.secondary && (
                      <p className="text-olive italic">{revFeedback.secondary}</p>
                    )}
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Compact assessment summary */}
          <div className="studio-panel p-5 space-y-3">
            <h3 className="font-bold text-[0.9rem] text-ink">Evaluation summary</h3>
            <p className="text-[0.82rem] text-olive leading-snug">
              {assessment.summary.depthAssessmentNote}
            </p>
            <div className="grid grid-cols-2 gap-2 text-[0.78rem] pt-1">
              <div className="p-2.5 rounded bg-paper border border-border">
                <span className="block text-olive">Verified checks</span>
                <span className="mono font-semibold text-green text-[1.05rem]">
                  {assessment.summary.verifiedCorrect}
                </span>
              </div>
              <div className="p-2.5 rounded bg-paper border border-border">
                <span className="block text-olive">Confirmed errors</span>
                <span className="mono font-semibold text-red text-[1.05rem]">
                  {assessment.summary.confirmedIssues}
                </span>
              </div>
              <div className="p-2.5 rounded bg-paper border border-border">
                <span className="block text-olive">Needs review</span>
                <span className="mono font-semibold text-[#8B651D] text-[1.05rem]">
                  {assessment.summary.needsReview}
                </span>
              </div>
              <div className="p-2.5 rounded bg-paper border border-border">
                <span className="block text-olive">Revisions done</span>
                <span className="mono font-semibold text-ink text-[1.05rem]">
                  {appliedRevisions.length}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onStartNew}
              className="no-print ms-btn-secondary w-full py-2 text-[0.84rem]"
            >
              Start another submission
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
