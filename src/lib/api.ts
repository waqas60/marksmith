import type {
  AcademicAssessmentResult,
  AcademicCatalog,
  AcademicLevelId,
  AssessmentRubric,
  AssessmentTypeId,
  CorrectionVerification,
  ExtractedItem,
  ServerCapabilities,
  SubjectId,
  TutorHintResponse,
  TutorSessionResponse,
  WrittenRevisionVerification,
} from '../types';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<{
  ok: boolean;
  capabilities: ServerCapabilities;
  disclosure: string;
}> {
  return handleJson(await fetch('/api/health'));
}

export async function recordVisitorHit(visitorId: string): Promise<number> {
  const data = await handleJson<{ count: number }>(
    await fetch('/api/visitors/hit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId }),
    })
  );
  return data.count;
}

export async function fetchCatalog(): Promise<AcademicCatalog> {
  return handleJson(await fetch('/api/catalog'));
}

export async function proposeRubric(payload: {
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText?: string;
  officialRubricText?: string;
}): Promise<AssessmentRubric> {
  const data = await handleJson<{ rubric: AssessmentRubric }>(
    await fetch('/api/rubric/propose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.rubric;
}

export async function extractPages(payload: {
  pages: Array<{ id: string; pageNumber: number; imageDataUrl: string }>;
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText?: string;
}): Promise<{
  questionText: string;
  items: ExtractedItem[];
  needsStudentReview: boolean;
  reviewReason?: string;
  pageSummaries: Array<{ pageNumber: number; itemCount: number; needsReview: boolean }>;
}> {
  const data = await handleJson<{
    extraction: {
      questionText: string;
      items: ExtractedItem[];
      needsStudentReview: boolean;
      reviewReason?: string;
      pageSummaries: Array<{ pageNumber: number; itemCount: number; needsReview: boolean }>;
    };
  }>(
    await fetch('/api/scan/extract-pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.extraction;
}

export async function evaluateSubmission(payload: {
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText: string;
  problemExpression?: string;
  officialRubricText?: string;
  rubric?: AssessmentRubric;
  items: ExtractedItem[];
}): Promise<AcademicAssessmentResult> {
  const data = await handleJson<{ assessment: AcademicAssessmentResult }>(
    await fetch('/api/assessment/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.assessment;
}

export async function checkMathCorrection(payload: {
  problem: { originalText: string; normalizedExpression: string };
  previousVerifiedExpression: string;
  originalIncorrectExpression: string;
  proposedExpression: string;
  stepId: string;
}): Promise<CorrectionVerification> {
  const data = await handleJson<{ verification: CorrectionVerification }>(
    await fetch('/api/solution/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.verification;
}

export async function checkWrittenRevision(payload: {
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText: string;
  criterionLabel: string;
  originalText: string;
  revisedText: string;
  previousIssue: string;
}): Promise<WrittenRevisionVerification> {
  const data = await handleJson<{ verification: WrittenRevisionVerification }>(
    await fetch('/api/assessment/correct-written', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.verification;
}

export async function startTutorSession(payload: {
  consentAccepted: boolean;
  mode: 'voice' | 'text';
  language: 'urdu' | 'english';
  academicLevel?: AcademicLevelId;
  subjectLabel?: string;
  problemText: string;
  verifiedSteps: string[];
  incorrectStep: string;
  mathematicalRule: string;
  correctionDirection: string;
  errorType?: string;
}): Promise<TutorSessionResponse> {
  const data = await handleJson<{ session: TutorSessionResponse }>(
    await fetch('/api/tutor/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.session;
}

export async function speakTutorText(
  text: string,
  language: 'urdu' | 'english'
): Promise<{ audioBase64: string; mimeType: string }> {
  return handleJson<{ audioBase64: string; mimeType: string }>(
    await fetch('/api/tutor/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language }),
    })
  );
}

export async function requestTutorHint(payload: {
  language: 'urdu' | 'english';
  academicLevel?: AcademicLevelId;
  subjectLabel?: string;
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
  const data = await handleJson<{ hint: TutorHintResponse }>(
    await fetch('/api/tutor/hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.hint;
}

export interface FullSolutionStep {
  stepNumber: number;
  latex: string;
  explanation: string;
}

export interface FullSolutionResponse {
  questionText: string;
  steps: FullSolutionStep[];
  finalAnswerLatex: string;
  finalAnswerPlain: string;
  verification: {
    verified: boolean;
    checkText: string;
    method: 'integral_differentiation' | 'equation_substitution' | 'derivative_match' | 'unverified';
  };
}

export async function fetchFullSolution(questionText: string): Promise<FullSolutionResponse> {
  const data = await handleJson<{ solution: FullSolutionResponse }>(
    await fetch('/api/solution/full', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionText }),
    })
  );
  return data.solution;
}

export async function checkRetryAttempt(payload: {
  questionText: string;
  previousWrong: string;
  attempt: string;
}): Promise<{ status: 'correct' | 'partial' | 'wrong'; feedback: string; hint: string }> {
  const data = await handleJson<{
    result: { status: 'correct' | 'partial' | 'wrong'; feedback: string; hint: string };
  }>(
    await fetch('/api/solution/check-attempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.result;
}
