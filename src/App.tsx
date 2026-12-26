import { useEffect, useState } from 'react';
import { Camera, Upload, Trash2 } from 'lucide-react';
import {
  extractHandwriting,
  fetchHealth,
  fetchSamples,
  markWorking,
} from './lib/api';
import {
  deleteSavedSession,
  loadSavedSessions,
  saveSessionLocally,
} from './lib/storage';
import { LOCAL_SAMPLE_SHEETS } from './data/samples';
import type {
  AppliedCorrection,
  CorrectionVerification,
  MarkingResult,
  ProblemInfo,
  SampleSheet,
  SavedSession,
  ServerCapabilities,
  StepInput,
} from './types';
import { Header } from './components/Header';
import { CurvedMarginArrow } from './components/HandDrawn';
import { MarkedPaperDemo } from './components/MarkedPaperDemo';
import { PaperScanner } from './components/PaperScanner';
import { TranscriptionReview } from './components/TranscriptionReview';
import { MarkedPaperWorkspace } from './components/MarkedPaperWorkspace';

type ActiveView = 'home' | 'scan' | 'review' | 'mark';

const DEFAULT_DISCLOSURE =
  'Before enabling live microphone audio with NEU urdu-realtime-1: NEU’s free beta may record conversations, and its team may review recordings and transcripts according to NEU’s published terms. Marksmith does not store raw audio on its servers. You can always use the typed Urdu tutor instead.';

export default function App() {
  const [view, setView] = useState<ActiveView>('home');
  const [samples, setSamples] = useState<SampleSheet[]>(LOCAL_SAMPLE_SHEETS);
  const [savedSessions, setSavedSessions] = useState<SavedSession[]>([]);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [disclosure, setDisclosure] = useState<string>(DEFAULT_DISCLOSURE);

  // Active workflow state
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [isSampleSession, setIsSampleSession] = useState<boolean>(false);
  const [croppedImageUrl, setCroppedImageUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<ProblemInfo>({
    originalText: '',
    normalizedExpression: '',
  });
  const [steps, setSteps] = useState<StepInput[]>([]);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [needsReview, setNeedsReview] = useState<boolean>(false);
  const [reviewReason, setReviewReason] = useState<string | undefined>(undefined);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [isMarking, setIsMarking] = useState<boolean>(false);
  const [markingResult, setMarkingResult] = useState<MarkingResult | null>(null);
  const [appliedCorrections, setAppliedCorrections] = useState<AppliedCorrection[]>([]);
  const [quickError, setQuickError] = useState<string | null>(null);

  useEffect(() => {
    setSavedSessions(loadSavedSessions());
    fetchHealth()
      .then((h) => {
        setCapabilities(h.capabilities);
        if (h.disclosure) setDisclosure(h.disclosure);
      })
      .catch(() => {});
    fetchSamples()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setSamples(list);
      })
      .catch(() => {});
  }, []);

  const persistSession = (
    id: string,
    prob: ProblemInfo,
    stepList: StepInput[],
    result: MarkingResult,
    corrections: AppliedCorrection[],
    isSample: boolean
  ) => {
    const unresolved = result.steps.filter(
      (s) => s.verdict === 'incorrect' && !corrections.some((c) => c.stepId === s.id)
    ).length;
    const session: SavedSession = {
      id,
      title: prob.originalText,
      createdAt: new Date().toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      }),
      status:
        unresolved > 0
          ? 'in_progress'
          : result.summary.uncertainSteps > 0
          ? 'needs_review'
          : 'corrected',
      summaryLine: result.summary.summaryLine,
      correctionsCount: corrections.length,
      isSample,
      problem: prob,
      steps: stepList,
      result,
      appliedCorrections: corrections,
    };
    setSavedSessions(saveSessionLocally(session));
  };

  const handleGoHome = () => {
    setView('home');
    setQuickError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartScan = () => {
    setCroppedImageUrl(null);
    setExtractionError(null);
    setQuickError(null);
    setIsSampleSession(false);
    setCurrentSessionId(`sheet-${Date.now()}`);
    setView('scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSkipToManualEntry = () => {
    setCroppedImageUrl(null);
    setExtractionError(null);
    setIsSampleSession(false);
    setCurrentSessionId(`manual-${Date.now()}`);
    setProblem({
      originalText: '',
      normalizedExpression: '',
      taskType: 'unknown',
    });
    setSteps([
      { id: 'step-1', originalText: '', normalizedExpression: '', confidence: 1 },
      { id: 'step-2', originalText: '', normalizedExpression: '', confidence: 1 },
    ]);
    setNeedsReview(false);
    setReviewReason(undefined);
    setView('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmPage = async (croppedDataUrl: string) => {
    setCroppedImageUrl(croppedDataUrl);
    setExtractionError(null);
    setIsExtracting(true);
    setView('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const extracted = await extractHandwriting(croppedDataUrl);
      setProblem(extracted.problem);
      setSteps(extracted.steps);
      setSubject(extracted.subject);
      setNeedsReview(extracted.needsStudentReview);
      setReviewReason(extracted.reviewReason);
    } catch (err) {
      setExtractionError(
        err instanceof Error
          ? err.message
          : 'Could not read the page automatically. Enter your steps below to check them with our math engine.'
      );
      setProblem({ originalText: '', normalizedExpression: '', taskType: 'unknown' });
      setSteps([
        { id: 'step-1', originalText: '', normalizedExpression: '', confidence: 1 },
        { id: 'step-2', originalText: '', normalizedExpression: '', confidence: 1 },
      ]);
      setNeedsReview(true);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleConfirmAndMark = async (confirmedProblem: ProblemInfo, confirmedSteps: StepInput[]) => {
    setIsMarking(true);
    setQuickError(null);
    try {
      const result = await markWorking(confirmedProblem, confirmedSteps, subject);
      setProblem(confirmedProblem);
      setSteps(confirmedSteps);
      setMarkingResult(result);
      setAppliedCorrections([]);
      const id = currentSessionId || `sheet-${Date.now()}`;
      setCurrentSessionId(id);
      persistSession(id, confirmedProblem, confirmedSteps, result, [], isSampleSession);
      setView('mark');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Unable to mark this working.');
    } finally {
      setIsMarking(false);
    }
  };

  const handleTrySample = async (sample: SampleSheet) => {
    setQuickError(null);
    setCroppedImageUrl(null);
    setIsSampleSession(true);
    setSubject(sample.subject);
    setProblem(sample.problem);
    setSteps(sample.steps);
    const id = `sample-${sample.id}-${Date.now()}`;
    setCurrentSessionId(id);

    try {
      const result = await markWorking(sample.problem, sample.steps, sample.subject);
      setMarkingResult(result);
      setAppliedCorrections([]);
      persistSession(id, sample.problem, sample.steps, result, [], true);
      setView('mark');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Could not load sample sheet.');
    }
  };

  const handleOpenSavedSession = (s: SavedSession) => {
    setCurrentSessionId(s.id);
    setIsSampleSession(s.isSample);
    setCroppedImageUrl(null);
    setProblem(s.problem);
    setSteps(s.steps);
    setMarkingResult(s.result);
    setAppliedCorrections(s.appliedCorrections);
    setView('mark');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApplyCorrection = (
    stepId: string,
    originalExpr: string,
    correctedExpr: string,
    verification: CorrectionVerification
  ) => {
    if (!markingResult) return;
    const nextCorrections: AppliedCorrection[] = [
      ...appliedCorrections.filter((c) => c.stepId !== stepId),
      {
        stepId,
        originalExpression: originalExpr,
        correctedExpression: correctedExpr,
        explanation: verification.explanation,
        timestamp: Date.now(),
      },
    ];
    setAppliedCorrections(nextCorrections);
    persistSession(
      currentSessionId,
      problem,
      steps,
      markingResult,
      nextCorrections,
      isSampleSession
    );
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[72rem] flex-col px-5 sm:px-8">
      <Header
        activeView={view}
        onGoHome={handleGoHome}
        onStartCheck={handleStartScan}
      />

      <main className="flex-1 pb-20">
        {quickError && (
          <div className="mt-4 p-3.5 border border-pen/40 bg-pen/10 rounded text-[0.92rem] text-ink">
            {quickError}
          </div>
        )}

        {/* HOME — Editorial storytelling layout matching the design reference */}
        {view === 'home' && (
          <>
            {/* 1. HERO */}
            <section className="pt-6 sm:pt-9">
              <div className="relative">
                <h1 className="display-heading relative text-[clamp(2.75rem,7.2vw,5.5rem)] leading-[0.95] text-ink">
                  <span className="block">Think you solved it?</span>
                  <span className="block mt-1">
                    Let’s check{' '}
                    <span className="relative inline-block">
                      <span className="hero-swipe">your working.</span>
                      {/* Desktop margin note + curved arrow (kept comfortably inside container) */}
                      <span
                        aria-hidden="true"
                        className="hidden desk:inline-flex items-center gap-1.5 ml-3 align-middle whitespace-nowrap pointer-events-none"
                      >
                        <CurvedMarginArrow className="w-11 h-5 text-pen shrink-0 translate-y-1" />
                        <span className="hand text-[1.7rem] text-pen -rotate-3 leading-[0.92] inline-block">
                          step by
                          <br />
                          step
                        </span>
                      </span>
                    </span>
                  </span>
                </h1>

                {/* Mobile compact handwritten margin note */}
                <p className="desk:hidden hand text-[1.45rem] text-pen -rotate-2 mt-2">
                  step by step, not just the final number
                </p>
              </div>

              <div className="mt-7 desk:mt-9 grid items-end gap-x-12 gap-y-7 desk:grid-cols-[minmax(0,1fr)_auto]">
                <p className="max-w-[36rem] text-[1.08rem] sm:text-[1.2rem] leading-[1.52] text-ink/90">
                  Capture your handwritten maths. Find the exact step where things went wrong.{' '}
                  <strong className="font-semibold text-ink">
                    Understand it and fix it with a teacher who explains in Urdu.
                  </strong>
                </p>

                <div className="flex flex-col items-start gap-2.5">
                  <div className="flex flex-wrap items-center gap-5 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={handleStartScan}
                      className="btn-ink px-6 py-4 text-[1.05rem] w-full sm:w-auto"
                    >
                      <span
                        aria-hidden="true"
                        className="w-3 h-3 rounded-full bg-pen shrink-0"
                      />
                      Check my working
                    </button>

                    <a
                      href="#example"
                      className="text-[1.05rem] font-semibold text-ink underline decoration-pen decoration-[2.5px] underline-offset-[6px] hover:opacity-80"
                    >
                      See an example
                    </a>
                  </div>

                  <p className="hand text-[1.45rem] text-pen -rotate-2 sm:ml-4">
                    no sign-up. your paper stays central.
                  </p>
                </div>
              </div>
            </section>

            {/* 2. REAL EXAMPLE OF MARKED WORK (Interactive) */}
            <MarkedPaperDemo onOpenFullSample={() => void handleTrySample(samples[0])} />

            {/* 3. BRING YOUR OWN SOLUTION + OR TRY A SAMPLE */}
            <section
              id="bring-your-own"
              className="mt-20 sm:mt-24 grid gap-x-14 gap-y-16 desk:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-start"
            >
              {/* Left: Bring your own handwritten solution */}
              <div>
                <h2 className="display-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">
                  Bring your own handwritten solution
                </h2>
                <p className="text-soft mt-2.5 max-w-[34rem]">
                  Photograph a notebook page or upload an image. Crop it cleanly, confirm the steps Marksmith reads, and get every line checked against symbolic math rules.
                </p>

                <div className="paper-sheet mt-6 p-6 sm:p-8">
                  <div className="masking-tape" aria-hidden="true" />
                  <p className="hand text-[1.6rem] text-pen mb-2">
                    capture → read → verify → fix
                  </p>
                  <p className="type text-[0.94rem] text-soft leading-relaxed mb-5">
                    Initial supported maths: algebraic simplification, linear equations, basic quadratic equations, rearrangement, and basic differentiation.
                  </p>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={handleStartScan}
                      className="btn-ink px-5 py-3 text-[0.98rem] flex-1"
                    >
                      <Camera className="w-4 h-4" />
                      Scan or upload page
                    </button>
                    <button
                      type="button"
                      onClick={handleSkipToManualEntry}
                      className="btn-outline px-5 py-3 text-[0.96rem]"
                    >
                      <Upload className="w-4 h-4" />
                      Type working instead
                    </button>
                  </div>

                  <p className="mt-4 text-[0.82rem] text-soft">
                    {capabilities?.geminiHandwritingExtraction
                      ? 'Gemini handwriting extraction is configured on the server.'
                      : 'Tip: Set GEMINI_API_KEY in .env to enable automatic photo reading. Manual entry and all samples work right now.'}
                  </p>
                </div>
              </div>

              {/* Right: Try a sample */}
              <div id="samples">
                <h2 className="display-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">
                  Or try a sample
                </h2>
                <p className="text-soft mt-2.5">
                  Three real worksheets ready to mark, tutor in Urdu, and fix step by step. No API key needed.
                </p>

                <div className="mt-6 space-y-4">
                  {samples.map((sample, idx) => (
                    <article
                      key={sample.id}
                      className={`index-card p-5 flex flex-col gap-3 transition-transform hover:rotate-0 ${
                        idx === 0
                          ? 'desk:-rotate-[0.8deg]'
                          : idx === 1
                          ? 'desk:rotate-[0.9deg]'
                          : 'desk:-rotate-[0.5deg]'
                      }`}
                    >
                      <div>
                        <h3 className="display-heading text-[1.35rem] leading-tight text-ink">
                          {sample.title}
                        </h3>
                        <p className="text-soft text-[0.92rem] mt-1">{sample.subtitle}</p>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="hand text-[1.35rem] text-pen">{sample.tag}</span>
                        <button
                          type="button"
                          onClick={() => void handleTrySample(sample)}
                          className="btn-outline px-4 py-1.5 text-[0.88rem] shrink-0"
                        >
                          Try this one
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. RECENT LOCAL SESSIONS (Sticky notes) */}
            {savedSessions.length > 0 && (
              <section className="mt-20 sm:mt-24">
                <h2 className="display-heading text-[1.9rem] sm:text-[2.3rem] text-ink">
                  Your recent sheets
                </h2>
                <p className="text-soft mt-1.5">
                  Kept privately in this browser only — no account required.
                </p>

                <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 desk:grid-cols-4 gap-4">
                  {savedSessions.map((s, idx) => (
                    <div
                      key={s.id}
                      className="sticky-note p-4 rounded-sm flex flex-col justify-between min-h-[9rem] relative"
                      style={{
                        transform: `rotate(${idx % 2 === 0 ? '-1.2deg' : '1.1deg'})`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenSavedSession(s)}
                        className="text-left bg-transparent border-0 p-0 cursor-pointer flex-1"
                      >
                        <p className="font-bold text-ink text-[0.95rem] leading-snug line-clamp-2">
                          {s.title}
                        </p>
                        <p
                          className="hand text-[1.25rem] mt-2"
                          style={{
                            color:
                              s.status === 'corrected'
                                ? '#438569'
                                : s.status === 'needs_review'
                                ? '#9A6E16'
                                : '#C94B45',
                          }}
                        >
                          {s.status === 'corrected'
                            ? 'corrected'
                            : s.status === 'needs_review'
                            ? 'needs review'
                            : 'in progress'}
                        </p>
                      </button>

                      <div className="flex items-center justify-between pt-2 text-[0.76rem] text-soft">
                        <span>{s.createdAt}</span>
                        <button
                          type="button"
                          onClick={() => setSavedSessions(deleteSavedSession(s.id))}
                          aria-label={`Remove saved sheet ${s.title}`}
                          className="hover:text-pen cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. WHAT MARKSMITH CHECKS & HOW IT WORKS */}
            <section id="how-it-marks" className="mt-20 sm:mt-24">
              <h2 className="display-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">
                How Marksmith checks your work
              </h2>
              <p className="text-soft mt-2.5 max-w-[42rem]">
                Anyone can copy a final answer. Real understanding comes from spotting the exact line where a sign, bracket, or rule slipped — and fixing it yourself.
              </p>

              <ol className="mt-9 grid gap-x-12 gap-y-8 desk:grid-cols-2">
                {[
                  {
                    num: '1',
                    title: 'Step-by-step reading with your approval',
                    body: 'Gemini reads your handwritten question, steps, bounding boxes, and confidence. Anything blurry stays amber for you to edit before marking starts.',
                  },
                  {
                    num: '2',
                    title: 'Math checked by code, not guesswork',
                    body: 'Every transformation is verified deterministically using symbolic mathematics (mathjs and nerdamer). Unsupported lines are marked Needs review instead of guessed wrong.',
                  },
                  {
                    num: '3',
                    title: 'The first-error principle',
                    body: 'If you slip on step 2, Marksmith highlights step 2 first and marks later lines as dependent — just like a fair teacher marking your notebook.',
                  },
                  {
                    num: '4',
                    title: 'What mistakes get caught',
                    body: 'Sign errors, missed distribution, bad cancellation, transposition errors, missing brackets, power rule mistakes, constant derivative errors, and division by zero.',
                  },
                  {
                    num: '5',
                    title: 'Guided Urdu correction loop',
                    body: 'The Urdu teacher receives only the verified context for one mistake and asks focused questions instead of handing over the final answer. Your fix is rechecked by the math engine.',
                  },
                  {
                    num: '6',
                    title: 'Privacy & NEU voice disclosure',
                    body: 'Marksmith stores no raw audio and requires no account. Before enabling live NEU urdu-realtime-1 beta voice, explicit consent is requested because the free beta may record and review conversations under NEU’s published terms. A typed Urdu tutor is always available.',
                  },
                ].map((item) => (
                  <li key={item.num} className="flex items-start gap-4">
                    <span className="hand text-[2.2rem] text-pen leading-none w-7 shrink-0 pt-0.5">
                      {item.num}
                    </span>
                    <div>
                      <h3 className="font-bold text-[1.06rem] text-ink leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-soft text-[0.95rem] mt-1 leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* 6. CLEAR FINAL CTA */}
            <section className="mt-20 sm:mt-24 pt-10 border-t border-border flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div>
                <p className="hand text-[1.5rem] text-pen">ready when you are</p>
                <h2 className="display-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">
                  Your working. Marked with meaning.
                </h2>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleStartScan}
                  className="btn-ink px-6 py-3.5 text-[1rem] w-full sm:w-auto"
                >
                  Check my working
                </button>
              </div>
            </section>
          </>
        )}

        {/* SCAN VIEW */}
        {view === 'scan' && (
          <PaperScanner
            onConfirmPage={(cropped) => void handleConfirmPage(cropped)}
            onCancel={handleGoHome}
            onSkipToManualEntry={handleSkipToManualEntry}
          />
        )}

        {/* TRANSCRIPTION REVIEW VIEW */}
        {view === 'review' && (
          <TranscriptionReview
            imageDataUrl={croppedImageUrl}
            initialProblem={problem}
            initialSteps={steps}
            needsReview={needsReview}
            reviewReason={reviewReason}
            extractionError={extractionError}
            isExtracting={isExtracting}
            onConfirmAndMark={(p, s) => void handleConfirmAndMark(p, s)}
            onBack={() => (croppedImageUrl ? setView('scan') : setView('home'))}
            isMarking={isMarking}
          />
        )}

        {/* MARKED WORKSPACE VIEW */}
        {view === 'mark' && markingResult && (
          <MarkedPaperWorkspace
            imageDataUrl={croppedImageUrl}
            problem={problem}
            result={markingResult}
            appliedCorrections={appliedCorrections}
            disclosureText={disclosure}
            isSample={isSampleSession}
            onApplyCorrection={handleApplyCorrection}
            onEditTranscription={() => setView('review')}
            onStartAnother={handleStartScan}
          />
        )}
      </main>

      {/* RESTRAINED EDITORIAL FOOTER */}
      <footer className="no-print border-t-2 border-dashed border-border py-8 text-[0.88rem] text-soft space-y-2">
        <p>
          Marksmith keeps session history in your browser only and never stores raw audio. Live voice tutoring is consent-gated for NEU’s experimental <code className="type text-[0.82rem]">urdu-realtime-1</code> beta, with a full typed Pakistani Urdu fallback.
        </p>
        <p>
          Set in <span className="text-ink">Fraunces</span>,{' '}
          <span className="text-ink">Instrument Sans</span>,{' '}
          <span className="text-ink">Courier Prime</span>, and{' '}
          <span className="text-ink">Caveat</span>.
        </p>
      </footer>
    </div>
  );
}
