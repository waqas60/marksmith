import { useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  MessageCircle,
  Mic,
  Printer,
  Send,
  Share2,
} from 'lucide-react';
import {
  checkMathCorrection,
  checkWrittenRevision,
  requestTutorHint,
  startTutorSession,
} from '../lib/api';
import { SmartMathLine } from '../lib/katex';
import type {
  AcademicAssessmentResult,
  AcademicFinding,
  AppliedRevision,
  CapturedPage,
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

function HandBox({ state }: { state: 'got_it' | 'wrong' | 'not_yet' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="w-5 h-5 shrink-0 mt-0.5">
      <path
        d="M4 5.5C9.5 4.2 15.2 4.8 19.6 5C20.2 10 19.4 15.2 19 19.6C13.6 20.1 8.4 19.4 4.2 19.1C3.9 14.3 4.3 9.7 4 5.5Z"
        stroke={state === 'not_yet' ? '#8c8375' : '#1b1915'}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {state === 'got_it' && (
        <path
          d="M5.5 12.2L10.2 16.8L20.5 3.5"
          stroke="#c8202a"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {state === 'wrong' && (
        <path
          d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
          stroke="#c8202a"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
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
  const [selectedId, setSelectedId] = useState<string>(
    assessment.summary.firstIssueId || assessment.findings[0]?.id || ''
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showPhoto, setShowPhoto] = useState(false);
  const [activePageNumber, setActivePageNumber] = useState(pages[0]?.pageNumber || 1);

  // Tutor state
  const [tutorOpen, setTutorOpen] = useState(false);
  const [language, setLanguage] = useState<'urdu' | 'english'>('urdu');
  const [showVoiceConsent, setShowVoiceConsent] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [tutorStatusNote, setTutorStatusNote] = useState<string | null>(null);
  const [tutorTurns, setTutorTurns] = useState<Array<{ role: 'tutor' | 'student'; text: string }>>([]);
  const [studentReply, setStudentReply] = useState('');
  const [loadingTutor, setLoadingTutor] = useState(false);

  // Correction box
  const [revisionInput, setRevisionInput] = useState('');
  const [checkingRev, setCheckingRev] = useState(false);
  const [revFeedback, setRevFeedback] = useState<{
    ok: boolean;
    message: string;
    secondary?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const activeId = hoveredId || selectedId;
  const selectedFinding: AcademicFinding | undefined =
    assessment.findings.find((f) => f.id === activeId) || assessment.findings[0];

  const getRevision = (id: string) => appliedRevisions.find((r) => r.findingId === id);

  const checklist =
    assessment.checklist && assessment.checklist.length > 0
      ? assessment.checklist
      : assessment.findings.map((f, idx) => ({
          id: `chk-${idx + 1}`,
          num: String(idx + 1),
          label: f.title,
          status: (f.verdict === 'correct' ? 'got_it' : 'not_yet') as 'got_it' | 'not_yet',
          note: f.marginNote,
        }));

  const misconceptions =
    assessment.misconceptions && assessment.misconceptions.length > 0
      ? assessment.misconceptions
      : assessment.findings
          .filter((f) => f.verdict === 'incorrect' && !getRevision(f.id))
          .map((f, idx) => ({
            id: `mis-${idx + 1}`,
            letter: String.fromCharCode(97 + idx),
            label: f.title,
            explanation: f.marginNote || f.explanation,
            linkedFindingId: f.id,
          }));

  const gotCount = checklist.filter((c) => c.status === 'got_it').length;
  const scoreLabel = assessment.summary.scoreLabel || `${gotCount}/${Math.max(1, checklist.length)}`;
  const scoreSublabel =
    assessment.summary.scoreSublabel ||
    (gotCount === checklist.length ? 'spot on!' : gotCount === 0 ? 'needs work!' : 'so close!');

  const nextQuestion =
    assessment.summary.nextQuestion ||
    selectedFinding?.correctionDirection ||
    'Try correcting the red-marked step below.';

  const activePage = pages.find((p) => p.pageNumber === activePageNumber) || pages[0] || null;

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
    setTutorOpen(true);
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
        mathematicalRule: selectedFinding.title,
        correctionDirection: selectedFinding.correctionDirection,
        errorType: selectedFinding.errorType,
      });
      if (s.unavailableReason) setTutorStatusNote(s.message);
      setTutorTurns([
        {
          role: 'tutor',
          text:
            language === 'english'
              ? selectedFinding.hintEnglish || s.openingPrompt
              : selectedFinding.hintUrdu || s.openingPromptUrdu,
        },
      ]);
    } catch (err) {
      setTutorStatusNote(err instanceof Error ? err.message : 'Tutor unavailable.');
    } finally {
      setLoadingTutor(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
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
        mathematicalRule: selectedFinding.title,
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
        { role: 'tutor', text: err instanceof Error ? err.message : 'Could not fetch reply.' },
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
          problem: { originalText: assessment.questionText, normalizedExpression: assessment.questionText },
          previousVerifiedExpression: getPreviousVerifiedMath(selectedFinding),
          originalIncorrectExpression: selectedFinding.normalizedExpression || selectedFinding.originalText,
          proposedExpression: revisionInput,
          stepId: selectedFinding.id,
        });
        setRevFeedback({
          ok: res.isCorrect,
          message: res.explanation,
          secondary: language === 'urdu' ? res.hintUrdu : res.hint,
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
          criterionLabel: selectedFinding.title,
          originalText: selectedFinding.originalText,
          revisedText: revisionInput,
          previousIssue: selectedFinding.explanation,
        });
        setRevFeedback({
          ok: res.improved,
          message: res.feedbackEnglish,
          secondary: res.feedbackUrdu,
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
        message: err instanceof Error ? err.message : 'Unable to check revision.',
      });
    } finally {
      setCheckingRev(false);
    }
  };

  const handleCopy = async () => {
    const text = [
      `Marksmith — ${assessment.questionText}`,
      `Score: ${scoreLabel} (${scoreSublabel})`,
      ...assessment.findings.map(
        (f, i) => `${i + 1}. ${f.originalText} -> ${f.verdict}: ${f.marginNote || f.explanation}`
      ),
      assessment.summary.verifiedFinalAnswer ? `Answer: ${assessment.summary.verifiedFinalAnswer}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  // Pick a crisp letter tag for each wrong step
  let wrongTagIdx = 0;
  let okTagIdx = 0;

  return (
    <section className="studio-fade pt-6 pb-20 space-y-8">
      {/* Top compact action bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {activePage && (
            <button
              type="button"
              onClick={() => setShowPhoto((v) => !v)}
              className="ms-btn-secondary px-4 py-2 text-[0.88rem]"
            >
              <ImageIcon className="w-4 h-4" />
              {showPhoto ? 'Hide original photo' : 'Show original photo'}
            </button>
          )}
          <button
            type="button"
            onClick={onEditSubmission}
            className="ms-btn-secondary px-4 py-2 text-[0.88rem]"
          >
            Edit text
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={() => window.print()} className="ms-btn-secondary px-3.5 py-2 text-[0.86rem]">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button type="button" onClick={handleCopy} className="ms-btn-secondary px-3.5 py-2 text-[0.86rem]">
            {copied ? <Check className="w-3.5 h-3.5 text-green" /> : <Share2 className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" onClick={onStartNew} className="ms-btn-primary px-4 py-2 text-[0.88rem]">
            Mark another
          </button>
        </div>
      </div>

      {/* Collapsible original uploaded photo (kept crisp, no muddy boxes) */}
      {showPhoto && activePage && (
        <div className="studio-panel p-4 space-y-3 max-w-[44rem]">
          <div className="flex items-center justify-between">
            <span className="mono text-[0.72rem] uppercase tracking-[0.08em] text-olive">
              Original photo · Page {activePage.pageNumber} of {pages.length}
            </span>
            {pages.length > 1 && (
              <div className="flex gap-1">
                {pages.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePageNumber(p.pageNumber)}
                    className={`px-2 py-0.5 rounded text-[0.74rem] mono border cursor-pointer ${
                      p.pageNumber === activePage.pageNumber
                        ? 'bg-ink text-surface border-ink'
                        : 'bg-paper text-ink border-line'
                    }`}
                  >
                    P{p.pageNumber}
                  </button>
                ))}
              </div>
            )}
          </div>
          <img
            src={activePage.croppedDataUrl}
            alt={`Original page ${activePage.pageNumber}`}
            className="w-full max-h-[30rem] object-contain rounded border border-line bg-paper"
          />
        </div>
      )}

      {/* CENTERPIECE: Ruled teacher-marked notebook paper + tilted checklist card */}
      <div className="grid grid-cols-1 gap-x-10 gap-y-9 desk:grid-cols-[minmax(0,1fr)_20rem] items-start">
        {/* RULED NOTEBOOK SHEET (.paper-sheet.paper-holes) */}
        <div className="paper-sheet paper-holes pl-9 pr-5 sm:pl-20 sm:pr-10 pt-8 pb-8 desk:-rotate-[0.55deg] min-w-0">
          <div className="tape" aria-hidden="true" />

          {/* Header row with question & red hand-drawn score loop */}
          <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
            <div className="min-w-0 flex-1">
              <div className="type font-bold text-ink text-[1.02rem] sm:text-[1.12rem] leading-[var(--rule)]">
                <SmartMathLine text={assessment.questionText} />
              </div>
              <p className="italic text-olive text-[0.92rem] mt-1">
                a student’s answer, marked line by line:
              </p>
            </div>

            <div className="relative flex flex-col items-center shrink-0 w-[6.5rem] sm:w-[7.8rem] select-none">
              <div className="relative flex items-center justify-center w-full h-[4.4rem] sm:h-[4.9rem]">
                <svg aria-hidden="true" viewBox="0 0 132 82" fill="none" className="absolute inset-0 w-full h-full">
                  <path
                    d="M64 8C29 6 6 22 8 44C10 66 36 77 70 75C105 73 126 55 123 36C120 17 94 7 58 10"
                    stroke="#c8202a"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    className="draw-loop"
                  />
                </svg>
                <span className="hand text-[2.25rem] sm:text-[2.7rem] text-red relative z-10">
                  {scoreLabel}
                </span>
              </div>
              <span className="hand text-[1.25rem] sm:text-[1.4rem] text-red -mt-1 -rotate-2">
                {scoreSublabel}
              </span>
            </div>
          </div>

          {/* Student lines with inline green / pink / yellow teacher highlights */}
          <div className="space-y-2.5 mt-4 type text-[0.98rem] sm:text-[1.06rem] leading-[var(--rule)] text-ink">
            {assessment.findings.map((f) => {
              const rev = getRevision(f.id);
              const isCorrect = Boolean(rev) || f.verdict === 'correct';
              const isWrong = !rev && f.verdict === 'incorrect';
              const tag = isCorrect
                ? f.tag || String(++okTagIdx)
                : isWrong
                ? f.tag || String.fromCharCode(97 + wrongTagIdx++)
                : '?';
              const markCls = isCorrect ? 'mark-proven' : isWrong ? 'mark-wrong' : 'mark-hearing';
              const isSelected = activeId === f.id;

              return (
                <div
                  key={f.id}
                  onMouseEnter={() => setHoveredId(f.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className="flex flex-wrap items-baseline gap-x-2 gap-y-1"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(f.id);
                      setRevFeedback(null);
                    }}
                    className={`text-left border-0 cursor-pointer ${markCls} ${
                      isSelected ? 'mark-active' : ''
                    } text-ink`}
                  >
                    <SmartMathLine text={rev ? rev.revisedText : f.originalText} />
                  </button>

                  {isCorrect && (
                    <span className="hand text-[1.32rem] text-red whitespace-nowrap">
                      ✓ {tag}
                    </span>
                  )}
                  {isWrong && (
                    <span className="hand text-[1.32rem] text-red whitespace-nowrap">
                      × {tag}
                    </span>
                  )}
                  {!isCorrect && !isWrong && (
                    <span className="hand text-[1.22rem] text-amber whitespace-nowrap">
                      {f.marginNote ? `— ${f.marginNote}` : 'check'}
                    </span>
                  )}

                  {rev && (
                    <span className="text-[0.76rem] text-olive line-through ml-1">
                      was: {f.originalText}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Handwritten red-pen teacher notes beneath the working */}
          <div className="pt-5 mt-5 border-t border-dashed border-rule space-y-2">
            {misconceptions.map((m) => (
              <p key={m.id} className="hand text-[1.35rem] sm:text-[1.48rem] text-red leading-snug">
                × {m.letter} {m.label} — {m.explanation}
              </p>
            ))}

            <p className="hand text-[1.3rem] sm:text-[1.42rem] text-red leading-snug pt-1">
              next question: “{nextQuestion}”
            </p>
          </div>
        </div>

        {/* TILTED CHECKLIST CARD (.studio-panel) */}
        <aside className="studio-panel p-5 desk:mt-6 desk:-ml-3 desk:rotate-[1.1deg] min-w-0">
          <div className="flex items-baseline justify-between pb-2.5 border-b-2 border-margin">
            <span className="hand text-[1.55rem] text-red">checking for…</span>
            <span className="hand text-[1.4rem] text-red">{scoreLabel}</span>
          </div>

          <ul className="divide-y divide-rule mt-1">
            {checklist.map((item) => (
              <li key={item.id} className="py-2.5">
                <div className="flex items-start gap-2.5">
                  <HandBox state={item.status === 'got_it' ? 'got_it' : 'not_yet'} />
                  <div className="min-w-0">
                    <p className="text-[0.9rem] font-semibold text-ink leading-snug">
                      <span className="type">{item.num}</span>{' '}
                      <span className={item.status === 'got_it' ? 'mark-proven' : ''}>
                        {item.label}
                      </span>
                    </p>
                    <p
                      className="hand text-[1.18rem] mt-0.5"
                      style={{ color: item.status === 'got_it' ? '#c8202a' : '#6f675a' }}
                    >
                      {item.status === 'got_it' ? 'got it' : 'not yet'}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {misconceptions.length > 0 && (
            <div className="pt-2.5 mt-1 border-t border-rule">
              <p className="hand text-[1.35rem] text-red mb-1">not quite right</p>
              <div className="space-y-1.5">
                {misconceptions.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (m.linkedFindingId) setSelectedId(m.linkedFindingId);
                    }}
                    className="w-full text-left flex items-start gap-2.5 py-1 px-1.5 -mx-1.5 rounded bg-transparent border-0 cursor-pointer hover:bg-desk/60"
                  >
                    <HandBox state="wrong" />
                    <span className="text-[0.88rem] font-semibold text-ink leading-snug">
                      <span className="type">{m.letter}</span>{' '}
                      <span className="mark-wrong">{m.label}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {assessment.summary.verifiedFinalAnswer && (
            <div className="pt-3 mt-3 border-t border-dashed border-line text-[0.86rem]">
              <p className="mono text-[0.68rem] uppercase tracking-[0.08em] text-olive mb-1">
                Expected result
              </p>
              <div className="text-ink font-semibold">
                <SmartMathLine text={assessment.summary.verifiedFinalAnswer} />
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* COMPACT FIX & URDU/ENGLISH TEACHER STRIP */}
      <div className="grid gap-6 desk:grid-cols-2 items-start pt-2">
        {/* Fix it yourself */}
        <form onSubmit={handleSubmitRevision} className="studio-panel p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-ink text-[1rem]">Fix this step</h2>
            {selectedFinding && (
              <span className="hand text-[1.2rem] text-red">{selectedFinding.title}</span>
            )}
          </div>

          {selectedFinding && (
            <p className="text-[0.88rem] text-olive leading-snug">
              {selectedFinding.explanation}
            </p>
          )}

          <textarea
            rows={2}
            value={revisionInput}
            onChange={(e) => setRevisionInput(e.target.value)}
            placeholder="Type your corrected step or answer..."
            className="type w-full px-3 py-2 bg-desk/50 border border-line rounded-[10px_13px_11px_12px] text-[0.92rem] text-ink focus:outline-none focus:border-ink"
          />

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={checkingRev || !revisionInput.trim()}
              className="ms-btn-primary px-5 py-2 text-[0.9rem]"
            >
              {checkingRev ? 'Checking…' : 'Check my fix'}
            </button>
          </div>

          {revFeedback && (
            <div
              className={`p-3 rounded text-[0.84rem] border ${
                revFeedback.ok ? 'bg-[#80d66026] border-[#4f9e34]/40' : 'bg-[#ff698c24] border-red/35'
              }`}
            >
              <p className="font-medium text-ink">{revFeedback.message}</p>
              {revFeedback.secondary && (
                <p className="text-olive italic mt-1">{revFeedback.secondary}</p>
              )}
            </div>
          )}
        </form>

        {/* Focused Urdu / English Teacher */}
        <div className="studio-panel p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-ink text-[1rem] inline-flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-red" />
              Ask teacher
            </h2>
            <div className="flex rounded border border-line overflow-hidden text-[0.76rem]">
              <button
                type="button"
                onClick={() => {
                  setLanguage('urdu');
                  setTutorOpen(false);
                }}
                className={`px-2.5 py-1 cursor-pointer border-0 ${
                  language === 'urdu' ? 'bg-ink text-surface' : 'bg-desk text-ink'
                }`}
              >
                Urdu
              </button>
              <button
                type="button"
                onClick={() => {
                  setLanguage('english');
                  setTutorOpen(false);
                }}
                className={`px-2.5 py-1 cursor-pointer border-0 ${
                  language === 'english' ? 'bg-ink text-surface' : 'bg-desk text-ink'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {!tutorOpen ? (
            <div className="space-y-2.5">
              <p className="text-[0.88rem] text-olive">
                Get a focused step-by-step hint in simple Pakistani Urdu or English without spoiling the answer.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={loadingTutor}
                  onClick={() => void handleOpenTutor('text')}
                  className="ms-btn-primary px-4 py-2 text-[0.88rem]"
                >
                  {loadingTutor ? 'Opening…' : `Teach me in ${language === 'urdu' ? 'Urdu' : 'English'}`}
                </button>
                <button
                  type="button"
                  onClick={() => setShowVoiceConsent((v) => !v)}
                  className="ms-btn-secondary px-3.5 py-2 text-[0.84rem]"
                >
                  <Mic className="w-3.5 h-3.5" /> Voice (beta)
                </button>
              </div>

              {showVoiceConsent && (
                <div className="p-3 rounded bg-desk border border-line text-[0.78rem] text-olive space-y-2">
                  <p>{disclosureText}</p>
                  <label className="flex items-start gap-2 text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5 accent-ink"
                    />
                    <span>I consent to NEU beta terms for live voice.</span>
                  </label>
                  <button
                    type="button"
                    disabled={!consentAccepted || loadingTutor}
                    onClick={() => void handleOpenTutor('voice')}
                    className="ms-btn-secondary px-3 py-1.5 text-[0.8rem]"
                  >
                    Start NEU voice
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {tutorStatusNote && (
                <p className="p-2 rounded bg-[#ffd6002b] border border-line text-[0.78rem] text-ink">
                  {tutorStatusNote}
                </p>
              )}
              <div className="space-y-2 max-h-[12rem] overflow-y-auto pr-1">
                {tutorTurns.map((t, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded text-[0.86rem] leading-snug ${
                      t.role === 'tutor'
                        ? 'bg-desk text-ink border border-line/60'
                        : 'bg-ink text-surface ml-6'
                    }`}
                  >
                    {t.text}
                  </div>
                ))}
              </div>
              <form onSubmit={handleSendReply} className="flex gap-2">
                <input
                  type="text"
                  value={studentReply}
                  onChange={(e) => setStudentReply(e.target.value)}
                  placeholder={language === 'urdu' ? 'Apna sawal likho…' : 'Ask a follow-up…'}
                  className="flex-1 min-w-0 px-3 py-2 bg-desk/50 border border-line rounded-[10px_13px_11px_12px] text-[0.86rem] focus:outline-none focus:border-ink"
                />
                <button
                  type="submit"
                  disabled={loadingTutor || !studentReply.trim()}
                  className="ms-btn-secondary px-3 py-2"
                  aria-label="Send"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
