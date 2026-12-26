import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldAlert, X, Check } from 'lucide-react';
import { checkCorrection, requestTutorHint, startTutorSession } from '../lib/api';
import type {
  CorrectionVerification,
  MarkedStep,
  ProblemInfo,
  TutorSessionResponse,
} from '../types';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface TutorTurn {
  role: 'tutor' | 'student';
  text: string;
}

interface UrduTutorPanelProps {
  problem: ProblemInfo;
  previousVerifiedExpression: string;
  verifiedSteps: string[];
  step: MarkedStep;
  subject?: string;
  disclosureText: string;
  onClose: () => void;
  onCorrectionVerified: (stepId: string, correctedExpression: string, verification: CorrectionVerification) => void;
}

export function UrduTutorPanel({
  problem,
  previousVerifiedExpression,
  verifiedSteps,
  step,
  subject,
  disclosureText,
  onClose,
  onCorrectionVerified,
}: UrduTutorPanelProps) {
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [session, setSession] = useState<TutorSessionResponse | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [studentMessage, setStudentMessage] = useState('');
  const [sendingHint, setSendingHint] = useState(false);

  // Correction input loop
  const [correctionInput, setCorrectionInput] = useState('');
  const [checkingCorrection, setCheckingCorrection] = useState(false);
  const [correctionFeedback, setCorrectionFeedback] = useState<CorrectionVerification | null>(null);

  // Optional browser speech dictation (transparently labeled, not NEU voice)
  const [dictating, setDictating] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleStart = async (requestedMode: 'voice' | 'text') => {
    setLoadingSession(true);
    try {
      const s = await startTutorSession({
        consentAccepted,
        mode: requestedMode,
        problemText: problem.originalText,
        verifiedSteps,
        incorrectStep: step.originalText,
        mathematicalRule: step.mathematicalRule,
        correctionDirection: step.correctionDirection,
        errorType: step.errorType,
      });
      setSession(s);
      if (s.openingPromptUrdu) {
        setTurns([{ role: 'tutor', text: s.openingPromptUrdu }]);
      }
    } catch (err) {
      setTurns([
        {
          role: 'tutor',
          text: err instanceof Error ? err.message : 'Tutor session could not start.',
        },
      ]);
    } finally {
      setLoadingSession(false);
    }
  };

  const handleSendStudentReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = studentMessage.trim();
    if (!msg) return;
    setStudentMessage('');
    const updatedTurns: TutorTurn[] = [...turns, { role: 'student', text: msg }];
    setTurns(updatedTurns);
    setSendingHint(true);
    try {
      const hint = await requestTutorHint({
        problemText: problem.originalText,
        verifiedSteps,
        incorrectStep: step.originalText,
        mathematicalRule: step.mathematicalRule,
        correctionDirection: step.correctionDirection,
        errorType: step.errorType,
        studentMessage: msg,
        turnNumber: Math.max(1, updatedTurns.filter((t) => t.role === 'student').length),
        history: updatedTurns,
      });
      setTurns((prev) => [
        ...prev,
        {
          role: 'tutor',
          text: `${hint.replyUrdu} ${hint.nextQuestionUrdu}`.trim(),
        },
      ]);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          role: 'tutor',
          text: err instanceof Error ? err.message : 'Could not fetch Urdu hint right now.',
        },
      ]);
    } finally {
      setSendingHint(false);
    }
  };

  const handleToggleDictation = () => {
    if (dictating) {
      recognitionRef.current?.stop();
      setDictating(false);
      return;
    }

    const SpeechRec = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRec) {
      setCorrectionFeedback({
        isCorrect: false,
        verdict: 'uncertain',
        explanation: 'Browser dictation is not available in this browser. Please type your corrected step.',
        mathematicalRule: 'Input',
        hint: 'Type your proposed expression directly below.',
        hintUrdu: 'Browser dictation available nahi hai, apna step type kar ke check karo.',
        evidence: 'No Web SpeechRecognition API.',
        normalizedProposed: '',
        isFinalSolution: false,
      });
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript || '';
      if (spoken) setCorrectionInput(spoken);
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    recognitionRef.current = rec;
    setDictating(true);
    rec.start();
  };

  const handleCheckCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionInput.trim()) return;
    setCheckingCorrection(true);
    setCorrectionFeedback(null);
    try {
      const verification = await checkCorrection({
        problem,
        previousVerifiedExpression,
        originalIncorrectExpression: step.normalizedExpression || step.originalText,
        proposedExpression: correctionInput,
        stepId: step.id,
        subject,
      });
      setCorrectionFeedback(verification);
      if (verification.isCorrect) {
        onCorrectionVerified(step.id, correctionInput.trim(), verification);
      } else {
        setTurns((prev) => [
          ...prev,
          {
            role: 'tutor',
            text: verification.hintUrdu,
          },
        ]);
      }
    } catch (err) {
      setCorrectionFeedback({
        isCorrect: false,
        verdict: 'uncertain',
        explanation: err instanceof Error ? err.message : 'Unable to check correction.',
        mathematicalRule: step.mathematicalRule,
        hint: 'Check your expression and retry.',
        hintUrdu: 'Dobara koshish karo.',
        evidence: 'Request failed.',
        normalizedProposed: '',
        isFinalSolution: false,
      });
    } finally {
      setCheckingCorrection(false);
    }
  };

  return (
    <div className="index-card border-2 border-ink p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <p className="hand text-[1.45rem] text-pen">Urdu teacher</p>
          <h3 className="font-bold text-ink text-[1.05rem] leading-tight">
            Fixing step {step.index + 1}: <span className="type">{step.originalText}</span>
          </h3>
          <p className="text-[0.8rem] text-soft mt-0.5">
            Scoped strictly to this mistake · {step.mathematicalRule}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Urdu tutor"
          className="text-soft hover:text-ink p-1 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Consent & Provider selection */}
      {!session && (
        <div className="space-y-3">
          <div className="p-3 rounded bg-desk border border-border text-[0.82rem] text-ink/90 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[#9A6E16] shrink-0 mt-0.5" />
            <p>{disclosureText}</p>
          </div>

          <label className="flex items-start gap-2 text-[0.84rem] text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-1 accent-ink"
            />
            <span>
              I understand that enabling live NEU beta voice may record and review conversations under NEU’s terms.
            </span>
          </label>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={!consentAccepted || loadingSession}
              onClick={() => handleStart('voice')}
              className="btn-outline px-4 py-2 text-[0.88rem]"
            >
              <Mic className="w-4 h-4" />
              Start NEU voice (beta)
            </button>
            <button
              type="button"
              disabled={loadingSession}
              onClick={() => handleStart('text')}
              className="btn-ink px-4 py-2 text-[0.88rem]"
            >
              {loadingSession ? 'Opening…' : 'Use typed Urdu tutor'}
            </button>
          </div>
        </div>
      )}

      {/* Active session state */}
      {session && (
        <div className="space-y-3">
          {session.unavailableReason && (
            <div className="p-2.5 rounded bg-uncertain/12 border border-uncertain/40 text-[0.8rem] text-ink">
              <strong>Live voice unavailable:</strong> {session.message}
              <div className="text-soft mt-0.5">{session.unavailableReason}</div>
            </div>
          )}

          {/* Focused Socratic turns */}
          <div className="space-y-2 max-h-[14rem] overflow-y-auto pr-1">
            {turns.map((turn, idx) => (
              <div
                key={idx}
                className={`p-3 rounded text-[0.9rem] leading-snug ${
                  turn.role === 'tutor'
                    ? 'bg-desk border border-border text-ink'
                    : 'bg-ink text-paper ml-6'
                }`}
              >
                <span className="block text-[0.7rem] uppercase tracking-[0.08em] opacity-70 mb-0.5">
                  {turn.role === 'tutor' ? 'Teacher (Urdu)' : 'You'}
                </span>
                {turn.text}
              </div>
            ))}
          </div>

          {/* Ask a short question / respond to teacher */}
          <form onSubmit={handleSendStudentReply} className="flex gap-2">
            <input
              type="text"
              value={studentMessage}
              onChange={(e) => setStudentMessage(e.target.value)}
              placeholder="Reply in Urdu or English (e.g. 'plus 6 karna tha?')"
              className="flex-1 min-w-0 px-3 py-2 text-[0.88rem] bg-paper border border-border rounded-[8px_11px_9px_10px] focus:outline-none focus:border-ink"
            />
            <button
              type="submit"
              disabled={sendingHint || !studentMessage.trim()}
              className="btn-outline px-3 py-2 text-[0.84rem]"
              aria-label="Send message to tutor"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Deterministic Correction Loop (always visible inside panel) */}
      <form onSubmit={handleCheckCorrection} className="pt-3 border-t-2 border-margin/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="tutor-correction-input" className="text-[0.84rem] font-bold text-ink">
            Propose your corrected step
          </label>
          <button
            type="button"
            onClick={handleToggleDictation}
            className={`inline-flex items-center gap-1 text-[0.78rem] font-medium cursor-pointer ${
              dictating ? 'text-pen' : 'text-soft hover:text-ink'
            }`}
            title="Uses your browser's speech recognition for dictating math"
          >
            {dictating ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {dictating ? 'Listening…' : 'Dictate (browser)'}
          </button>
        </div>

        <div className="flex gap-2">
          <input
            id="tutor-correction-input"
            type="text"
            value={correctionInput}
            onChange={(e) => setCorrectionInput(e.target.value)}
            placeholder={`Replace "${step.originalText}"`}
            className="type flex-1 min-w-0 px-3 py-2 text-[0.95rem] bg-desk border border-border rounded-[8px_11px_9px_10px] focus:outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={checkingCorrection || !correctionInput.trim()}
            className="btn-ink px-4 py-2 text-[0.88rem]"
          >
            {checkingCorrection ? 'Checking…' : 'Verify'}
          </button>
        </div>

        <p className="text-[0.76rem] text-soft">
          Checked deterministically by Marksmith’s math engine — never by the language model alone.
        </p>

        {correctionFeedback && (
          <div
            className={`p-3 rounded text-[0.85rem] border ${
              correctionFeedback.isCorrect
                ? 'bg-correct/12 border-correct/40 text-ink'
                : 'bg-pen/10 border-pen/30 text-ink'
            }`}
          >
            <p className="font-semibold flex items-start gap-1.5">
              {correctionFeedback.isCorrect && (
                <Check className="w-4 h-4 text-correct shrink-0 mt-0.5" />
              )}
              <span>{correctionFeedback.explanation}</span>
            </p>
            {correctionFeedback.hintUrdu && (
              <p className="text-soft italic mt-1">{correctionFeedback.hintUrdu}</p>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
