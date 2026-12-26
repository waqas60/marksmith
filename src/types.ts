export type AcademicLevelId = 'school' | 'college' | 'undergraduate' | 'masters';

export type SubjectId =
  | 'mathematics'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'computer_science'
  | 'electrical_engineering'
  | 'mechanical_engineering'
  | 'statistics'
  | 'economics'
  | 'english'
  | 'pakistan_studies'
  | 'islamiat'
  | 'history'
  | 'other';

export type AssessmentTypeId =
  | 'mathematical_solution'
  | 'numerical_problem'
  | 'conceptual_explanation'
  | 'short_answer'
  | 'long_written_answer'
  | 'proof_derivation'
  | 'programming_pseudocode'
  | 'technical_report'
  | 'analytical_critical'
  | 'laboratory_report';

export interface AcademicLevelProfile {
  id: AcademicLevelId;
  label: string;
  shortLabel: string;
  audience: string;
  depthStandard: string;
  terminologyExpectation: string;
  reasoningExpectation: string;
  minimumRecommendedWords: number;
  evaluationChecklist: string[];
}

export interface SubjectProfile {
  id: SubjectId;
  label: string;
  domain: string;
  verificationMode: 'hybrid_deterministic' | 'rubric_evidence';
  domainFocus: string;
  coreChecks: string[];
  honestyNote: string;
  requiresUnitsHint: boolean;
  supportsMathEngine: boolean;
}

export interface AssessmentTypeProfile {
  id: AssessmentTypeId;
  label: string;
  structureExpectation: string;
  recommendedFor: string[];
  defaultCriteriaFocus: string[];
}

export interface AcademicCatalog {
  levels: AcademicLevelProfile[];
  subjects: SubjectProfile[];
  assessmentTypes: AssessmentTypeProfile[];
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RubricCriterion {
  id: string;
  label: string;
  description: string;
  weightLabel: string;
  source: 'official' | 'ai_generated';
  requiredAtLevel?: AcademicLevelId;
}

export interface AssessmentRubric {
  source: 'official' | 'ai_generated';
  title: string;
  notice?: string;
  criteria: RubricCriterion[];
}

export interface CapturedPage {
  id: string;
  pageNumber: number;
  originalDataUrl: string;
  croppedDataUrl: string;
  detectConfidence: number;
  enhanced: boolean;
}

export interface ExtractedItem {
  id: string;
  originalText: string;
  normalizedExpression: string;
  confidence: number;
  boundingBox?: BoundingBox;
  ambiguousSymbols?: string[];
  note?: string;
  pageNumber: number;
  kind?: 'math_step' | 'text_paragraph' | 'code_block' | 'equation' | 'diagram_note';
}

export type VerificationStatus =
  | 'deterministic_verified'
  | 'ai_suggestion'
  | 'rubric_check'
  | 'unverifiable';

export type FindingVerdict = 'correct' | 'incorrect' | 'uncertain' | 'dependent' | 'addressed' | 'partial' | 'missing';

export interface AcademicFinding {
  id: string;
  index: number;
  pageNumber: number;
  originalText: string;
  normalizedExpression: string;
  verdict: FindingVerdict;
  verificationSource: VerificationStatus;
  confidence: number;
  criterionId: string;
  criterionLabel: string;
  title: string;
  explanation: string;
  evidenceQuote: string;
  correctionDirection: string;
  hintUrdu: string;
  hintEnglish: string;
  isFirstError: boolean;
  needsReview: boolean;
  boundingBox?: BoundingBox;
  errorType?: string;
  marginNote?: string;
  tag?: string;
}

export interface PaperChecklistItem {
  id: string;
  num: string;
  label: string;
  status: 'got_it' | 'not_yet';
  note?: string;
}

export interface PaperMisconception {
  id: string;
  letter: string;
  label: string;
  explanation: string;
  linkedFindingId?: string;
}

export interface CriterionEvaluation {
  criterionId: string;
  label: string;
  description: string;
  status: 'strong' | 'partial' | 'missing' | 'needs_review';
  verificationSource: VerificationStatus;
  findingNote: string;
  evidenceQuote: string;
}

export interface AcademicAssessmentResult {
  academicLevel: {
    id: AcademicLevelId;
    label: string;
    depthStandard: string;
    reasoningExpectation: string;
  };
  subject: {
    id: SubjectId;
    label: string;
    domain: string;
    verificationMode: 'hybrid_deterministic' | 'rubric_evidence';
    honestyNote: string;
  };
  assessmentType: {
    id: AssessmentTypeId;
    label: string;
    structureExpectation: string;
  };
  questionText: string;
  rubric: AssessmentRubric;
  findings: AcademicFinding[];
  criterionEvaluations: CriterionEvaluation[];
  missingPoints: string[];
  strengths: string[];
  summary: {
    itemsReviewed: number;
    verifiedCorrect: number;
    confirmedIssues: number;
    suggestionsAndPartial: number;
    needsReview: number;
    firstIssueId: string | null;
    summaryLine: string;
    depthAssessmentNote: string;
    disclaimer: string;
    verifiedFinalAnswer: string | null;
    scoreLabel?: string;
    scoreSublabel?: string;
    nextQuestion?: string;
  };
  checklist?: PaperChecklistItem[];
  misconceptions?: PaperMisconception[];
  engineTrace: {
    usedDeterministicMath: boolean;
    usedGeminiAnalysis: boolean;
    usedOfficialRubric: boolean;
    pagesAnalyzed: number;
  };
}

export interface CorrectionVerification {
  isCorrect: boolean;
  verdict: string;
  errorType?: string;
  explanation: string;
  mathematicalRule: string;
  hint: string;
  hintUrdu: string;
  evidence: string;
  normalizedProposed: string;
  isFinalSolution: boolean;
}

export interface WrittenRevisionVerification {
  improved: boolean;
  status: 'improved' | 'partial' | 'needs_more_depth';
  feedbackEnglish: string;
  feedbackUrdu: string;
  verificationSource: VerificationStatus;
}

export interface AppliedRevision {
  findingId: string;
  originalText: string;
  revisedText: string;
  feedback: string;
  source: VerificationStatus;
  timestamp: number;
}

export interface SavedSubmission {
  id: string;
  title: string;
  createdAt: string;
  academicLevelLabel: string;
  subjectLabel: string;
  assessmentTypeLabel: string;
  pagesCount: number;
  summaryLine: string;
  revisionsCount: number;
  assessment: AcademicAssessmentResult;
  items: ExtractedItem[];
  appliedRevisions: AppliedRevision[];
}

export interface ServerCapabilities {
  geminiHandwritingExtraction: boolean;
  geminiAcademicAnalysis: boolean;
  geminiUrduTextTutor: boolean;
  neuUrduRealtimeVoice: boolean;
  deterministicMathEngine: boolean;
  multiPageSubmissions: boolean;
}

export interface TutorSessionResponse {
  sessionId: string;
  provider: string;
  mode: 'voice' | 'text';
  language: 'urdu' | 'english';
  status: 'ready' | 'unavailable' | 'consent_required';
  voiceAvailable: boolean;
  message: string;
  openingPrompt: string;
  openingPromptUrdu: string;
  disclosure: string;
  unavailableReason?: string;
}

export interface TutorHintResponse {
  provider: string;
  language: 'urdu' | 'english';
  reply: string;
  replyUrdu: string;
  nextQuestion: string;
  nextQuestionUrdu: string;
  remindsNoFinalAnswer: boolean;
}
