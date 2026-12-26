import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  MessageCircle,
  Send,
  Check,
  BookOpen,
} from 'lucide-react';
import {
  checkRetryAttempt,
  fetchFullSolution,
  requestTutorHint,
  startTutorSession,
  type FullSolutionResponse,
} from '../lib/api';
import { MathFormula, SmartMathLine } from '../lib/katex';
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

export function AcademicWorkspace({
  pages,
  assessment,
  appliedRevisions,
  onApplyRevision,
  onEditSubmission,
  onStartNew,
}: AcademicWorkspaceProps) {
  const [showPhoto, setShowPhoto] = useState(false);

  // Identify the FIRST wrong/partial step only (one mistake at a time)
  const firstWrongFinding: AcademicFinding | undefined = assessment.findings.find(
    (f) => f.verdict === 'incorrect' || f.verdict === 'partial'
  );
  const initiallyCorrect =
    assessment.findings.length > 0 && !firstWrongFinding && assessment.findings.every((f) => f.verdict === 'correct');

  const [solved, setSolved] = useState(initiallyCorrect);
  const [attemptCount, setAttemptCount] = useState(0);
  const [retryInput, setRetryInput] = useState('');
  const [checkingRetry, setCheckingRetry] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<{
    status: 'correct' | 'partial' | 'wrong';
    feedback: string;
    hint: string;
  } | null>(null);

  // Handwritten full solution (revealed step by step)
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [loadingSolution, setLoadingSolution] = useState(false);
  const [fullSolution, setFullSolution] = useState<FullSolutionResponse | null>(null);
  const [revealedSteps, setRevealedSteps] = useState(1);
  const [solutionError, setSolutionError] = useState<string | null>(null);

  // Ask teacher (CLOSED by default, clean Urdu/English chat, ZERO technical warnings)
  const [teacherOpen, setTeacherOpen] = useState(false);
  const [language, setLanguage] = useState<'urdu' | 'english'>('urdu');
  const [tutorTurns, setTutorTurns] = useState<Array<{ role: 'tutor' | 'student'; text: string }>>([]);
  const [studentReply, setStudentReply] = useState('');
  const [loadingTutor, setLoadingTutor] = useState(false);

  const canShowFullSolution = solved || attemptCount >= 1;
  const activePage = pages[0] || null;

  const getRevision = (id: string) => appliedRevisions.find((r) => r.findingId === id);

  const handleCheckFix = async (e: React.FormEvent) => {
    e.preventDefault();
    const attempt = retryInput.trim();
    if (!attempt) return;
    setCheckingRetry(true);
    setRetryFeedback(null);
    setAttemptCount((c) => c + 1);
    try {
      const res = await checkRetryAttempt({
        questionText: assessment.questionText,
        previousWrong: firstWrongFinding?.originalText || '',
        attempt,
      });
      setRetryFeedback(res);
      if (res.status === 'correct') {
        setSolved(true);
        if (firstWrongFinding) {
          onApplyRevision({
            findingId: firstWrongFinding.id,
            originalText: firstWrongFinding.originalText,
            revisedText: attempt,
            feedback: res.feedback,
            source: 'rubric_check',
            timestamp: Date.now(),
          });
        }
      }
    } catch {
      setRetryFeedback({
        status: 'partial',
        feedback: 'Nice try! Check your step against the hint and give it another go.',
        hint: firstWrongFinding?.correctionDirection || '',
      });
    } finally {
      setCheckingRetry(false);
    }
  };

  const handleToggleSolution = async () => {
    if (!canShowFullSolution) return;
    if (solutionOpen) {
      setSolutionOpen(false);
      return;
    }
    setSolutionOpen(true);
    if (fullSolution) return;

    setLoadingSolution(true);
    setSolutionError(null);
    try {
      const sol = await fetchFullSolution(assessment.questionText);
      setFullSolution(sol);
      setRevealedSteps(1);
    } catch {
      setSolutionError('Could not load the full solution right now. Please try again.');
    } finally {
      setLoadingSolution(false);
    }
  };

  const handleOpenTeacher = async (nextLang?: 'urdu' | 'english') => {
    const lang = nextLang || language;
    setLanguage(lang);
    setTeacherOpen(true);
    setLoadingTutor(true);
    try {
      const s = await startTutorSession({
        consentAccepted: false,
        mode: 'text',
        language: lang,
        academicLevel: assessment.academicLevel.id,
        subjectLabel: assessment.subject.label,
        problemText: assessment.questionText,
        verifiedSteps: [],
        incorrectStep: firstWrongFinding?.originalText || assessment.findings[0]?.originalText || '',
        mathematicalRule: firstWrongFinding?.title || 'Next step',
        correctionDirection: firstWrongFinding?.correctionDirection || '',
        errorType: firstWrongFinding?.errorType,
      });
      setTutorTurns([
        {
          role: 'tutor',
          text:
            lang === 'english'
              ? firstWrongFinding?.hintEnglish || s.openingPrompt
              : firstWrongFinding?.hintUrdu || s.openingPromptUrdu,
        },
      ]);
    } catch {
      setTutorTurns([
        {
          role: 'tutor',
          text:
            lang === 'english'
              ? firstWrongFinding?.correctionDirection || 'Tell me which part feels tricky.'
              : firstWrongFinding?.hintUrdu || 'Batao kis step mein mushkil lag rahi hai?',
        },
      ]);
    } finally {
      setLoadingTutor(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = studentReply.trim();
    if (!msg) return;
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
        incorrectStep: firstWrongFinding?.originalText || '',
        mathematicalRule: firstWrongFinding?.title || '',
        correctionDirection: firstWrongFinding?.correctionDirection || '',
        errorType: firstWrongFinding?.errorType,
        studentMessage: msg,
        turnNumber: Math.max(1, nextTurns.filter((t) => t.role === 'student').length),
        history: nextTurns,
      });
      const reply = (language === 'english' ? hint.reply : hint.replyUrdu).trim();
      setTutorTurns((prev) => [...prev, { role: 'tutor', text: reply }]);
    } catch {
      setTutorTurns((prev) => [
        ...prev,
        {
          role: 'tutor',
          text:
            language === 'english'
              ? 'Take another look at the first highlighted step and try one small change.'
              : 'Pehle highlighted step ko dobara dekho aur ek chhota step try karo.',
        },
      ]);
    } finally {
      setLoadingTutor(false);
    }
  };

  const currentHintText = retryFeedback?.hint || firstWrongFinding?.correctionDirection || '';

  return (
    <section className="studio-fade max-w-[70rem] mx-auto pt-5 pb-16 space-y-5">
      {/* Subtle utility actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5 text-[0.86rem]">
        <div className="flex items-center gap-3">
          {activePage && (
            <button
              type="button"
              onClick={() => setShowPhoto((v) => !v)}
              className="inline-flex items-center gap-1.5 text-olive hover:text-ink underline underline-offset-4 cursor-pointer bg-transparent border-0 p-0"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {showPhoto ? 'Hide photo' : 'View original photo'}
            </button>
          )}
          <button
            type="button"
            onClick={onEditSubmission}
            className="text-olive hover:text-ink underline underline-offset-4 cursor-pointer bg-transparent border-0 p-0"
          >
            Edit text
          </button>
        </div>

        <button
          type="button"
          onClick={onStartNew}
          className="text-ink font-semibold underline decoration-red decoration-2 underline-offset-4 hover:opacity-80 cursor-pointer bg-transparent border-0 p-0"
        >
          Check another page
        </button>
      </div>

      {showPhoto && activePage && (
        <div className="studio-panel p-3.5">
          <img
            src={activePage.croppedDataUrl}
            alt="Your uploaded page"
            className="w-full max-h-[26rem] object-contain rounded border border-line bg-paper"
          />
        </div>
      )}

      {/* HORIZONTAL TWO-COLUMN ON DESKTOP (no heavy scrolling), SINGLE COLUMN ON MOBILE */}
      <div className="grid grid-cols-1 gap-6 desk:grid-cols-[minmax(0,1.18fr)_minmax(0,0.92fr)] items-start">
        {/* LEFT: Lined notebook paper — 1. Question + 2. Student's solution */}
        <div className="paper-sheet paper-holes pl-9 pr-5 sm:pl-20 sm:pr-9 pt-[0.75rem] pb-7 desk:sticky desk:top-6 min-w-0">
          <div className="tape" aria-hidden="true" />

          {/* 1. Question */}
          <div className="min-h-[calc(var(--rule)*2)] flex items-center text-ink text-[1.02rem] sm:text-[1.08rem] leading-[var(--rule)]">
            <SmartMathLine text={assessment.questionText} />
          </div>

          {/* 2. Student's solution — highlight ONLY the first wrong step, aligned cleanly inside ruled gaps */}
          <div className="text-[1rem] sm:text-[1.06rem] text-ink">
            {assessment.findings.map((f) => {
              const rev = getRevision(f.id);
              const isFirstWrong = !solved && firstWrongFinding?.id === f.id;
              const hlClass = isFirstWrong
                ? 'mark-wrong'
                : solved || rev
                ? 'mark-proven'
                : '';

              return (
                <div key={f.id} className="min-h-[var(--rule)] flex items-center py-0.5">
                  <span className={`inline-block leading-snug ${hlClass}`}>
                    <SmartMathLine text={rev ? rev.revisedText : f.originalText} />
                  </span>
                </div>
              );
            })}
          </div>

          {/* Correct state message */}
          {solved && (
            <div className="pt-3 border-t border-dashed border-rule flex items-center gap-2 text-green font-semibold text-[1.05rem]">
              <Check className="w-5 h-5 shrink-0" />
              <span>Correct! Well done</span>
            </div>
          )}
        </div>

        {/* RIGHT: 3. What went wrong → 4. Hint → 5. Try again → Show full solution → 6. Ask teacher */}
        <div className="space-y-4 min-w-0">
          {!solved && firstWrongFinding && (
            <div className="space-y-3.5">
              {/* 3. What went wrong */}
              <div className="studio-panel p-4 sm:p-5 space-y-1.5">
                <h2 className="font-bold text-ink text-[0.96rem]">What went wrong</h2>
                <p className="text-ink/90 text-[0.95rem] leading-relaxed">
                  {firstWrongFinding.explanation}
                </p>
              </div>

              {/* 4. Hint */}
              {currentHintText && (
                <div className="studio-panel p-4 sm:p-5 space-y-1.5 border-l-4 border-l-amber">
                  <h2 className="font-bold text-ink text-[0.96rem]">Hint</h2>
                  <p className="text-ink/90 text-[0.95rem] leading-relaxed">
                    <SmartMathLine text={currentHintText} prose />
                  </p>
                </div>
              )}

              {/* 5. Try again */}
              <form onSubmit={handleCheckFix} className="studio-panel p-4 sm:p-5 space-y-3">
                <h2 className="font-bold text-ink text-[0.96rem]">Try again</h2>
                <textarea
                  rows={2}
                  value={retryInput}
                  onChange={(e) => setRetryInput(e.target.value)}
                  placeholder="Write your next try here..."
                  className="type w-full px-3 py-2 bg-desk/50 border border-line rounded-[10px_13px_11px_12px] text-[0.94rem] text-ink focus:outline-none focus:border-ink"
                />
                <button
                  type="submit"
                  disabled={checkingRetry || !retryInput.trim()}
                  className="ms-btn-primary px-5 py-2 text-[0.92rem] w-full sm:w-auto"
                >
                  {checkingRetry ? 'Checking…' : 'Check my fix'}
                </button>

                {retryFeedback && (
                  <div
                    className={`p-3 rounded text-[0.9rem] border ${
                      retryFeedback.status === 'correct'
                        ? 'bg-[#80d66026] border-[#4f9e34]/40 text-ink'
                        : 'bg-[#ffd6002b] border-line text-ink'
                    }`}
                  >
                    <p className="font-medium">
                      {retryFeedback.status === 'correct' ? 'Correct! Well done. ' : ''}
                      {retryFeedback.feedback}
                    </p>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Show full solution button */}
          <div className="space-y-4">
            <button
              type="button"
              disabled={!canShowFullSolution || loadingSolution}
              onClick={() => void handleToggleSolution()}
              className={`w-full py-2.5 px-5 text-[0.95rem] ${
                canShowFullSolution ? 'ms-btn-secondary' : 'ms-btn-secondary opacity-55 cursor-not-allowed'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              {!canShowFullSolution
                ? 'Try once first'
                : loadingSolution
                ? 'Writing solution…'
                : solutionOpen
                ? 'Hide full solution'
                : 'Show full solution'}
            </button>

            {solutionError && (
              <p className="text-[0.86rem] text-red text-center">{solutionError}</p>
            )}
          </div>

          {/* 6. Ask teacher — CLOSED by default */}
          <div className="studio-panel overflow-hidden">
            <button
              type="button"
              onClick={() => {
                if (!teacherOpen) {
                  if (tutorTurns.length === 0) void handleOpenTeacher(language);
                  else setTeacherOpen(true);
                } else {
                  setTeacherOpen(false);
                }
              }}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 bg-transparent border-0 cursor-pointer text-left"
            >
              <span className="inline-flex items-center gap-2 font-bold text-ink text-[0.95rem]">
                <MessageCircle className="w-4 h-4 text-red" />
                Ask teacher
              </span>
              {teacherOpen ? (
                <ChevronDown className="w-4 h-4 text-olive" />
              ) : (
                <ChevronRight className="w-4 h-4 text-olive" />
              )}
            </button>

            {teacherOpen && (
              <div className="px-5 pb-5 pt-1 border-t border-border/60 space-y-3">
                <div className="flex items-center justify-end gap-1 pt-2">
                  <div className="flex rounded border border-line overflow-hidden text-[0.78rem]">
                    <button
                      type="button"
                      onClick={() => void handleOpenTeacher('urdu')}
                      className={`px-3 py-1 cursor-pointer border-0 ${
                        language === 'urdu' ? 'bg-ink text-surface' : 'bg-desk text-ink'
                      }`}
                    >
                      Urdu
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenTeacher('english')}
                      className={`px-3 py-1 cursor-pointer border-0 ${
                        language === 'english' ? 'bg-ink text-surface' : 'bg-desk text-ink'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-[12rem] overflow-y-auto pr-1">
                  {tutorTurns.map((t, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded text-[0.88rem] leading-snug ${
                        t.role === 'tutor'
                          ? 'bg-desk text-ink border border-line/60'
                          : 'bg-ink text-surface ml-6'
                      }`}
                    >
                      <SmartMathLine text={t.text} prose />
                    </div>
                  ))}
                  {loadingTutor && (
                    <p className="text-[0.82rem] text-olive italic">Thinking…</p>
                  )}
                </div>

                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={studentReply}
                    onChange={(e) => setStudentReply(e.target.value)}
                    placeholder={language === 'urdu' ? 'Apna sawal likho…' : 'Ask a question…'}
                    className="flex-1 min-w-0 px-3 py-2 bg-desk/50 border border-line rounded-[10px_13px_11px_12px] text-[0.88rem] focus:outline-none focus:border-ink"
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
      </div>

      {/* Handwritten step-by-step solution (full width below when opened) */}
      {solutionOpen && fullSolution && (
        <div className="paper-sheet paper-holes pl-9 pr-5 sm:pl-20 sm:pr-10 pt-8 pb-8 space-y-4">
          <div className="tape" aria-hidden="true" />

          <p className="hand text-[1.55rem] text-[#1f3a60]">Step-by-step solution</p>

          <div className="space-y-4">
            {fullSolution.steps.slice(0, revealedSteps).map((step) => (
              <div key={step.stepNumber} className="space-y-0.5">
                <div className="handwritten-ink text-[1.3rem] sm:text-[1.48rem] leading-relaxed flex flex-wrap items-baseline gap-x-2">
                  <span className="opacity-75 text-[1.15rem]">Step {step.stepNumber}:</span>
                  <MathFormula expr={step.latex} />
                </div>
                <p className="handwritten-ink text-[1.08rem] sm:text-[1.18rem] opacity-80 pl-1">
                  {step.explanation}
                </p>
              </div>
            ))}
          </div>

          {revealedSteps < fullSolution.steps.length ? (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setRevealedSteps((r) => Math.min(fullSolution.steps.length, r + 1))}
                className="ms-btn-primary px-5 py-2 text-[0.92rem]"
              >
                Next step →
              </button>
            </div>
          ) : (
            <div className="pt-4 mt-2 border-t border-dashed border-rule space-y-3">
              {fullSolution.finalAnswerLatex && (
                <div className="handwritten-ink">
                  <span className="block text-[1.15rem] opacity-75 mb-1">Final answer:</span>
                  <span className="final-answer-box text-[1.35rem] sm:text-[1.55rem]">
                    <MathFormula expr={fullSolution.finalAnswerLatex} />
                  </span>
                </div>
              )}

              <p
                className="handwritten-ink text-[1.18rem] sm:text-[1.28rem]"
                style={{ color: fullSolution.verification.verified ? '#2c6e31' : '#6b4e00' }}
              >
                {fullSolution.verification.checkText}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
