import type {
  CorrectionVerification,
  ExtractedProblem,
  MarkingResult,
  ProblemInfo,
  SampleSheet,
  ServerCapabilities,
  StepInput,
  TutorHintResponse,
  TutorSessionResponse,
} from '../types';

export interface ApiError {
  error: string;
  code?: string;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data as ApiError;
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<{
  ok: boolean;
  capabilities: ServerCapabilities;
  disclosure: string;
}> {
  const res = await fetch('/api/health');
  return handleJson(res);
}

export async function fetchSamples(): Promise<SampleSheet[]> {
  const res = await fetch('/api/samples');
  const data = await handleJson<{ samples: SampleSheet[] }>(res);
  return data.samples;
}

export async function extractHandwriting(imageDataUrl: string): Promise<ExtractedProblem> {
  const res = await fetch('/api/scan/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl }),
  });
  const data = await handleJson<{ extraction: ExtractedProblem }>(res);
  return data.extraction;
}

export async function markWorking(
  problem: ProblemInfo,
  steps: StepInput[],
  subject?: string
): Promise<MarkingResult> {
  const res = await fetch('/api/solution/mark', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ problem, steps, subject }),
  });
  const data = await handleJson<{ result: MarkingResult }>(res);
  return data.result;
}

export async function checkCorrection(payload: {
  problem: ProblemInfo;
  previousVerifiedExpression: string;
  originalIncorrectExpression: string;
  proposedExpression: string;
  stepId: string;
  subject?: string;
}): Promise<CorrectionVerification> {
  const res = await fetch('/api/solution/correct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ verification: CorrectionVerification }>(res);
  return data.verification;
}

export async function startTutorSession(payload: {
  consentAccepted: boolean;
  mode: 'voice' | 'text';
  problemText: string;
  verifiedSteps: string[];
  incorrectStep: string;
  mathematicalRule: string;
  correctionDirection: string;
  errorType?: string;
}): Promise<TutorSessionResponse> {
  const res = await fetch('/api/tutor/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ session: TutorSessionResponse }>(res);
  return data.session;
}

export async function requestTutorHint(payload: {
  problemText: string;
  verifiedSteps: string[];
  incorrectStep: string;
  mathematicalRule: string;
  correctionDirection: string;
  errorType?: string;
  studentMessage: string;
  turnNumber: number;
  history?: Array<{ role: 'tutor' | 'student'; text: string }>;
}): Promise<TutorHintResponse> {
  const res = await fetch('/api/tutor/hint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ hint: TutorHintResponse }>(res);
  return data.hint;
}
