export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SubjectType =
  | 'algebra'
  | 'linear_equation'
  | 'quadratic_equation'
  | 'rearrangement'
  | 'differentiation'
  | 'unknown';

export type TaskType = 'solve' | 'simplify' | 'rearrange' | 'differentiate' | 'unknown';

export interface ProblemInfo {
  originalText: string;
  normalizedExpression: string;
  variable?: string;
  taskType?: TaskType;
}

export interface StepInput {
  id: string;
  originalText: string;
  normalizedExpression: string;
  confidence: number;
  boundingBox?: BoundingBox;
  ambiguousSymbols?: string[];
  note?: string;
}

export interface ExtractedProblem {
  problem: ProblemInfo;
  steps: StepInput[];
  subject: SubjectType;
  needsStudentReview: boolean;
  reviewReason?: string;
}

export type StepVerdict = 'correct' | 'incorrect' | 'uncertain' | 'dependent';

export interface MarkedStep {
  id: string;
  index: number;
  originalText: string;
  normalizedExpression: string;
  verdict: StepVerdict;
  errorType?: string;
  mathematicalRule: string;
  explanation: string;
  evidence: string;
  confidence: number;
  correctionDirection: string;
  boundingBox?: BoundingBox;
  isFirstError: boolean;
  needsReview: boolean;
  dependentOnStepId?: string;
  suggestedHintUrdu: string;
}

export interface MarkingSummary {
  totalSteps: number;
  correctSteps: number;
  incorrectSteps: number;
  uncertainSteps: number;
  dependentSteps: number;
  firstErrorStepId: string | null;
  verifiedFinalAnswer: string | null;
  conceptsToImprove: string[];
  summaryLine: string;
}

export interface MarkingResult {
  problem: {
    originalText: string;
    normalizedExpression: string;
    variable: string;
    taskType: TaskType;
  };
  subject: string;
  steps: MarkedStep[];
  summary: MarkingSummary;
  engineNotes: string[];
}

export interface CorrectionVerification {
  isCorrect: boolean;
  verdict: StepVerdict;
  errorType?: string;
  explanation: string;
  mathematicalRule: string;
  hint: string;
  hintUrdu: string;
  evidence: string;
  normalizedProposed: string;
  isFinalSolution: boolean;
}

export interface AppliedCorrection {
  stepId: string;
  originalExpression: string;
  correctedExpression: string;
  explanation: string;
  timestamp: number;
}

export interface SampleSheet {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  subject: SubjectType;
  problem: {
    originalText: string;
    normalizedExpression: string;
    variable: string;
    taskType: Exclude<TaskType, 'unknown'>;
  };
  steps: {
    id: string;
    originalText: string;
    normalizedExpression: string;
    confidence: number;
  }[];
  exampleCorrections: string[];
}

export interface SavedSession {
  id: string;
  title: string;
  createdAt: string;
  status: 'in_progress' | 'corrected' | 'needs_review';
  summaryLine: string;
  correctionsCount: number;
  isSample: boolean;
  problem: ProblemInfo;
  steps: StepInput[];
  result: MarkingResult;
  appliedCorrections: AppliedCorrection[];
}

export interface ServerCapabilities {
  geminiHandwritingExtraction: boolean;
  geminiUrduTextTutor: boolean;
  neuUrduRealtimeVoice: boolean;
  deterministicMathEngine: boolean;
}

export interface TutorSessionResponse {
  sessionId: string;
  provider: 'neu-urdu-realtime-1' | 'gemini-urdu-text' | 'builtin-urdu-text';
  mode: 'voice' | 'text';
  status: 'ready' | 'unavailable' | 'consent_required';
  voiceAvailable: boolean;
  message: string;
  openingPromptUrdu: string;
  disclosure: string;
  unavailableReason?: string;
}

export interface TutorHintResponse {
  provider: 'gemini-urdu-text' | 'builtin-urdu-text';
  replyUrdu: string;
  nextQuestionUrdu: string;
  remindsNoFinalAnswer: boolean;
}
