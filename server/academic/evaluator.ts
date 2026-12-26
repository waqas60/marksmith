import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { hasGeminiKey, serverConfig } from '../env.js';
import { markSolution, type StepVerdict } from '../math/engine.js';
import type { BoundingBox } from '../schemas.js';
import {
  buildProposedRubric,
  getAcademicLevel,
  getAssessmentTypeProfile,
  getSubjectProfile,
  type AcademicLevelId,
  type AssessmentRubric,
  type AssessmentTypeId,
  type SubjectId,
} from './catalog.js';

export type VerificationStatus =
  | 'deterministic_verified'
  | 'ai_suggestion'
  | 'rubric_check'
  | 'unverifiable';

export type FindingVerdict = StepVerdict | 'addressed' | 'partial' | 'missing';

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
  checklist: PaperChecklistItem[];
  misconceptions: PaperMisconception[];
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
    scoreLabel: string;
    scoreSublabel: string;
    nextQuestion: string;
  };
  engineTrace: {
    usedDeterministicMath: boolean;
    usedGeminiAnalysis: boolean;
    usedOfficialRubric: boolean;
    pagesAnalyzed: number;
  };
}

export interface EvaluationInputItem {
  id: string;
  originalText: string;
  normalizedExpression: string;
  confidence: number;
  boundingBox?: BoundingBox;
  pageNumber?: number;
  kind?: 'math_step' | 'text_paragraph' | 'code_block' | 'equation' | 'diagram_note';
}

export interface EvaluateAssessmentInput {
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText: string;
  problemExpression?: string;
  officialRubricText?: string;
  rubric?: AssessmentRubric;
  items: EvaluationInputItem[];
}

const GeminiTeacherSchema = z.object({
  itemNotes: z.array(
    z.object({
      id: z.string(),
      verdict: z.enum(['correct', 'partial', 'incorrect', 'uncertain']),
      title: z.string(),
      marginNote: z.string(),
      explanation: z.string(),
      correctionDirection: z.string(),
      hintUrdu: z.string(),
      hintEnglish: z.string(),
    })
  ),
  checklist: z.array(
    z.object({
      num: z.string(),
      label: z.string(),
      status: z.enum(['got_it', 'not_yet']),
      note: z.string().optional(),
    })
  ),
  misconceptions: z.array(
    z.object({
      letter: z.string(),
      label: z.string(),
      explanation: z.string(),
      linkedFindingId: z.string().optional(),
    })
  ),
  nextQuestion: z.string(),
  missingPoints: z.array(z.string()),
  strengths: z.array(z.string()),
  depthAssessmentNote: z.string(),
  verifiedFinalAnswer: z.string().optional(),
});

function parseOfficialRubric(text: string, levelId: AcademicLevelId): AssessmentRubric {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s\-•*\d.)]+/, '').trim())
    .filter((l) => l.length >= 6);

  const criteria = (lines.length > 0 ? lines.slice(0, 8) : [text.trim()]).map((line, idx) => ({
    id: `official-${idx + 1}`,
    label: line.length > 52 ? `${line.slice(0, 50).trim()}…` : line,
    description: line,
    weightLabel: 'Supplied',
    source: 'official' as const,
    requiredAtLevel: levelId,
  }));

  return {
    source: 'official',
    title: 'Instructor-supplied rubric',
    notice: 'Following the marking criteria you supplied.',
    criteria,
  };
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function looksLikeQuestionLine(text: string, questionText: string): boolean {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ');
  const q = questionText.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^(q\.?\s*\d*\.?\s*)?(evaluate|solve|find|prove|show that|differentiate|integrate|explain|define|write|state)\s*[:.]?/i.test(t)) {
    return true;
  }
  if (q.length >= 8 && t === q) return true;
  return false;
}

function looksLikeQuantitativeStep(item: EvaluationInputItem, subjectSupportsMath: boolean): boolean {
  if (item.kind === 'math_step' || item.kind === 'equation') return true;
  if (!subjectSupportsMath) return false;
  const t = item.originalText.trim();
  if (/[=]/.test(t) && t.length <= 100 && !/[.!?]\s+[A-Z]/.test(t)) return true;
  if (/^[0-9a-zA-Z()+\-*/^.,\s'"'=\\{}]+$/.test(t) && t.length <= 80 && /[0-9]/.test(t)) return true;
  return false;
}

function isUnsupportedMathTopic(questionText: string): boolean {
  return /(∫|\\int|\bintegrate\b|\bintegration\b|\bantiderivative\b|\bpartial\s+diff|\blaplace\b|\bfourier\b|\beigenvalue\b|\bmatrix\b|\bdeterminant\b|\bprove\s+by\s+induction\b|\bcontradiction\b|\bepsilon-delta\b)/i.test(
    questionText
  );
}

function buildScoreSublabel(got: number, total: number, wrongCount: number): string {
  if (total === 0) return 'reviewed';
  if (got === total && wrongCount === 0) return 'spot on!';
  if (got === 0) return 'needs work!';
  if (got / total >= 0.7) return 'so close!';
  return 'keep going!';
}

export async function evaluateAssessment(
  input: EvaluateAssessmentInput
): Promise<AcademicAssessmentResult> {
  const level = getAcademicLevel(input.academicLevel);
  const subject = getSubjectProfile(input.subject);
  const assessmentType = getAssessmentTypeProfile(input.assessmentType);

  const rubric: AssessmentRubric = input.officialRubricText?.trim()
    ? parseOfficialRubric(input.officialRubricText, input.academicLevel)
    : input.rubric && input.rubric.criteria.length > 0
    ? input.rubric
    : buildProposedRubric(input.academicLevel, input.subject, input.assessmentType);

  const pagesAnalyzed = Math.max(1, ...input.items.map((i) => i.pageNumber || 1));

  // Filter out duplicated question line from being graded as a student mistake
  const studentItems = input.items.filter(
    (item, idx) => !(idx === 0 && input.items.length > 1 && looksLikeQuestionLine(item.originalText, input.questionText))
  );
  const workingItems = studentItems.length > 0 ? studentItems : input.items;
  const fullStudentText = workingItems.map((i) => i.originalText).join('\n');
  const totalWords = countWords(fullStudentText);

  const findings: AcademicFinding[] = [];
  const strengths: string[] = [];
  const missingPoints: string[] = [];
  let checklist: PaperChecklistItem[] = [];
  let misconceptions: PaperMisconception[] = [];
  let nextQuestion = '';
  let usedDeterministicMath = false;
  let usedGeminiAnalysis = false;
  let verifiedFinalAnswer: string | null = null;
  let firstIssueId: string | null = null;

  // 1. Deterministic symbolic check for supported algebraic/equation/differentiation math
  const quantItems = workingItems.filter((item) =>
    looksLikeQuantitativeStep(item, subject.supportsMathEngine || /[=]/.test(item.originalText))
  );
  const skipMathForUnsupported = isUnsupportedMathTopic(input.questionText);

  const mathVerdictsById = new Map<
    string,
    {
      verdict: StepVerdict;
      rule: string;
      explanation: string;
      evidence: string;
      correctionDirection: string;
      hintUrdu: string;
      isFirstError: boolean;
      needsReview: boolean;
      errorType?: string;
    }
  >();

  if (quantItems.length > 0 && !skipMathForUnsupported) {
    try {
      const mathRes = markSolution({
        problem: {
          originalText: input.questionText,
          normalizedExpression: input.problemExpression?.trim() || input.questionText,
        },
        steps: quantItems.map((q) => ({
          id: q.id,
          originalText: q.originalText,
          normalizedExpression: q.normalizedExpression || q.originalText,
          confidence: q.confidence,
          boundingBox: q.boundingBox,
        })),
      });

      // Only adopt deterministic results if they actually resolved (not all 'uncertain')
      const resolvedAny = mathRes.steps.some((s) => s.verdict === 'correct' || s.verdict === 'incorrect');
      if (resolvedAny) {
        usedDeterministicMath = true;
        verifiedFinalAnswer = mathRes.summary.verifiedFinalAnswer;
        for (const s of mathRes.steps) {
          mathVerdictsById.set(s.id, {
            verdict: s.verdict,
            rule: s.mathematicalRule,
            explanation: s.explanation,
            evidence: s.evidence,
            correctionDirection: s.correctionDirection,
            hintUrdu: s.suggestedHintUrdu,
            isFirstError: s.isFirstError,
            needsReview: s.needsReview,
            errorType: s.errorType,
          });
        }
      }
    } catch {
      usedDeterministicMath = false;
    }
  }

  // 2. Build baseline findings (never grading the question itself)
  for (let i = 0; i < workingItems.length; i++) {
    const item = workingItems[i];
    const pageNumber = item.pageNumber || 1;
    const lowConf = item.confidence < 0.65;
    const mathCheck = mathVerdictsById.get(item.id);

    if (lowConf) {
      findings.push({
        id: item.id,
        index: i,
        pageNumber,
        originalText: item.originalText,
        normalizedExpression: item.normalizedExpression,
        verdict: 'uncertain',
        verificationSource: 'unverifiable',
        confidence: item.confidence,
        criterionId: rubric.criteria[0]?.id || 'crit-1',
        criterionLabel: 'Handwriting check',
        title: 'Unclear handwriting',
        marginNote: 'hard to read — double check this line',
        explanation: 'This line was too blurry or ambiguous to mark confidently. Edit the transcription if needed.',
        evidenceQuote: item.originalText,
        correctionDirection: 'Compare against your original page and confirm any misread symbols.',
        hintUrdu: 'Is line ki writing saaf parhi nahi gayi. Original page dekh kar text confirm karo.',
        hintEnglish: 'Please verify this line against your original photo before marking.',
        isFirstError: false,
        needsReview: true,
        boundingBox: item.boundingBox,
        errorType: 'ambiguous_transcription',
      });
      continue;
    }

    if (mathCheck) {
      if (mathCheck.isFirstError && !firstIssueId) firstIssueId = item.id;
      findings.push({
        id: item.id,
        index: i,
        pageNumber,
        originalText: item.originalText,
        normalizedExpression: item.normalizedExpression,
        verdict: mathCheck.verdict,
        verificationSource: mathCheck.verdict === 'uncertain' ? 'unverifiable' : 'deterministic_verified',
        confidence: mathCheck.verdict === 'uncertain' ? 0.5 : 0.96,
        criterionId: rubric.criteria[1]?.id || rubric.criteria[0]?.id || 'crit-2',
        criterionLabel: mathCheck.rule,
        title:
          mathCheck.verdict === 'correct'
            ? 'Correct step'
            : mathCheck.verdict === 'incorrect'
            ? mathCheck.rule
            : mathCheck.verdict === 'dependent'
            ? 'Follows earlier mistake'
            : 'Needs review',
        marginNote:
          mathCheck.verdict === 'correct'
            ? 'correct step'
            : mathCheck.verdict === 'incorrect'
            ? mathCheck.explanation
            : mathCheck.verdict === 'dependent'
            ? 'depends on the earlier error'
            : 'check this step',
        explanation: mathCheck.explanation,
        evidenceQuote: mathCheck.evidence,
        correctionDirection: mathCheck.correctionDirection,
        hintUrdu: mathCheck.hintUrdu,
        hintEnglish: mathCheck.correctionDirection,
        isFirstError: mathCheck.isFirstError,
        needsReview: mathCheck.needsReview,
        boundingBox: item.boundingBox,
        errorType: mathCheck.errorType,
      });
      continue;
    }

    findings.push({
      id: item.id,
      index: i,
      pageNumber,
      originalText: item.originalText,
      normalizedExpression: item.normalizedExpression,
      verdict: 'uncertain',
      verificationSource: 'unverifiable',
      confidence: item.confidence,
      criterionId: rubric.criteria[0]?.id || 'crit-1',
      criterionLabel: 'Needs Verification',
      title: 'I cannot verify this step reliably',
      marginNote: 'needs verification',
      explanation: 'Configure GEMINI_API_KEY for full step-by-step teacher marking on non-algebraic work.',
      evidenceQuote: item.originalText,
      correctionDirection: 'Check each rule, unit, and assumption carefully.',
      hintUrdu: 'Is step ko carefully check karo — rule, units aur assumptions sahi lagaye hain?',
      hintEnglish: 'Review this step against the governing rule, units, and assumptions.',
      isFirstError: false,
      needsReview: true,
      boundingBox: item.boundingBox,
    });
  }

  // 3. Real teacher-grade step-by-step Gemini examiner (works for calculus, integration, physics, CS, essays — EVERYTHING!)
  let depthAssessmentNote = usedDeterministicMath
    ? 'Algebraic steps were checked deterministically.'
    : 'Reviewing submitted work step by step.';

  if (hasGeminiKey()) {
    try {
      const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });
      const prompt = `You are a warm, sharp, expert human teacher marking a student's handwritten paper with a red pen and green/yellow/pink highlighters.

Question asked:
${input.questionText}

${input.officialRubricText?.trim() ? `Instructor rubric:\n${input.officialRubricText}\n` : ''}

Student's actual working lines (preserve IDs exactly):
${workingItems.map((it) => `- id="${it.id}": ${it.originalText}`).join('\n')}

Your job — mark this like a real teacher who actually helps the student learn:
1. Evaluate EVERY student working line in itemNotes (using the exact same id):
   - verdict: "correct" (genuinely right), "incorrect" (contains a real mistake), "partial" (right idea / propagated from earlier mistake / missing something like +C or units), or "uncertain" (truly unreadable).
   - title: short 2–5 word teacher label (e.g. "Split product integral", "Propagated error (+C added)").
   - marginNote: crisp, human, red-pen note (max 14 words) explaining what went wrong or right on THAT exact line.
   - explanation: clear, specific explanation referencing the exact formula/rule/concept involved.
   - correctionDirection: one actionable hint pointing toward the right method WITHOUT spoiling everything unnecessarily (though naming the rule like "Integration by parts: ∫u dv = uv - ∫v du" is super helpful!).
   - hintUrdu: warm 1–2 sentence Roman Urdu nudge.
   - hintEnglish: warm 1–2 sentence English nudge.
2. Build a crisp checklist of 3 to 5 key ideas/steps expected for THIS exact question:
   - Each item has num ("1", "2", "3"...), short label (3–7 words, e.g. "Recognized integration by parts", "Chose u = x and dv = e^x dx", "Included constant + C"), status ("got_it" or "not_yet").
   - Be HONEST and accurate! Mark "got_it" ONLY if the student actually did it on the page.
3. List any specific misconceptions in misconceptions (letter "a", "b", ..., short crisp label like "Treats ∫(f·g) as ∫f · ∫g", plus 1-sentence explanation and linkedFindingId if matching an item id).
4. Write nextQuestion: ONE specific, motivating teacher follow-up question targeting the biggest missing step or mistake.
5. Do NOT use robotic filler, bureaucratic rubric jargon, or say "I cannot verify" when you clearly know the math/science/concept! Only say uncertain if the handwriting itself is unreadable or genuinely ambiguous.
6. Set verifiedFinalAnswer to the concise correct final answer (e.g. "(x - 1)e^x + C") so the teacher summary stays helpful.
7. Output JSON only.`;

      const interaction = await ai.interactions.create({
        model: serverConfig.geminiModel,
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              itemNotes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    verdict: { type: 'string', enum: ['correct', 'partial', 'incorrect', 'uncertain'] },
                    title: { type: 'string' },
                    marginNote: { type: 'string' },
                    explanation: { type: 'string' },
                    correctionDirection: { type: 'string' },
                    hintUrdu: { type: 'string' },
                    hintEnglish: { type: 'string' },
                  },
                  required: ['id', 'verdict', 'title', 'marginNote', 'explanation', 'correctionDirection', 'hintUrdu', 'hintEnglish'],
                },
              },
              checklist: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    num: { type: 'string' },
                    label: { type: 'string' },
                    status: { type: 'string', enum: ['got_it', 'not_yet'] },
                    note: { type: 'string' },
                  },
                  required: ['num', 'label', 'status'],
                },
              },
              misconceptions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    letter: { type: 'string' },
                    label: { type: 'string' },
                    explanation: { type: 'string' },
                    linkedFindingId: { type: 'string' },
                  },
                  required: ['letter', 'label', 'explanation'],
                },
              },
              nextQuestion: { type: 'string' },
              missingPoints: { type: 'array', items: { type: 'string' } },
              strengths: { type: 'array', items: { type: 'string' } },
              depthAssessmentNote: { type: 'string' },
              verifiedFinalAnswer: { type: 'string' },
            },
            required: ['itemNotes', 'checklist', 'misconceptions', 'nextQuestion', 'missingPoints', 'strengths', 'depthAssessmentNote'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '';
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = GeminiTeacherSchema.safeParse(JSON.parse(cleaned));

      if (parsed.success) {
        usedGeminiAnalysis = true;
        depthAssessmentNote = parsed.data.depthAssessmentNote;
        nextQuestion = parsed.data.nextQuestion;
        if (parsed.data.verifiedFinalAnswer) verifiedFinalAnswer = parsed.data.verifiedFinalAnswer;

        // Assign checklist directly
        checklist = parsed.data.checklist.map((c, idx) => ({
          id: `chk-${idx + 1}`,
          num: c.num || String(idx + 1),
          label: c.label,
          status: c.status,
          note: c.note,
        }));

        // Assign misconceptions directly
        misconceptions = parsed.data.misconceptions.map((m, idx) => ({
          id: `mis-${idx + 1}`,
          letter: m.letter || String.fromCharCode(97 + idx),
          label: m.label,
          explanation: m.explanation,
          linkedFindingId: m.linkedFindingId,
        }));

        // Apply teacher step notes directly by item id (never override verified deterministic math!)
        let misCursor = 0;
        let okCursor = 0;
        for (const note of parsed.data.itemNotes) {
          const fIdx = findings.findIndex((f) => f.id === note.id);
          if (fIdx === -1) continue;
          if (findings[fIdx].verificationSource === 'deterministic_verified') continue;

          const tag =
            note.verdict === 'correct'
              ? String(++okCursor)
              : note.verdict === 'incorrect'
              ? String.fromCharCode(97 + misCursor++)
              : '?';

          findings[fIdx] = {
            ...findings[fIdx],
            verdict: note.verdict,
            verificationSource: 'ai_suggestion',
            title: note.title,
            marginNote: note.marginNote,
            explanation: note.explanation,
            correctionDirection: note.correctionDirection,
            hintUrdu: note.hintUrdu,
            hintEnglish: note.hintEnglish,
            needsReview: note.verdict === 'uncertain',
            tag,
          };
          if (!firstIssueId && (note.verdict === 'incorrect' || note.verdict === 'partial')) {
            firstIssueId = findings[fIdx].id;
            findings[fIdx].isFirstError = true;
          }
        }

        missingPoints.splice(0, missingPoints.length, ...parsed.data.missingPoints);
        strengths.splice(0, strengths.length, ...parsed.data.strengths);
      }
    } catch {
      // Keep deterministic/baseline findings cleanly if Gemini call fails
    }
  }

  // Fallback checklist if Gemini was unavailable
  if (checklist.length === 0) {
    checklist = findings.map((f, idx) => ({
      id: `chk-${idx + 1}`,
      num: String(idx + 1),
      label: f.title,
      status: f.verdict === 'correct' ? 'got_it' : 'not_yet',
      note: f.marginNote,
    }));
  }
  if (misconceptions.length === 0) {
    misconceptions = findings
      .filter((f) => f.verdict === 'incorrect')
      .map((f, idx) => ({
        id: `mis-${idx + 1}`,
        letter: String.fromCharCode(97 + idx),
        label: f.title,
        explanation: f.explanation,
        linkedFindingId: f.id,
      }));
  }
  if (!nextQuestion) {
    const firstBad = findings.find((f) => f.verdict === 'incorrect' || f.verdict === 'partial');
    nextQuestion = firstBad
      ? firstBad.correctionDirection
      : totalWords > 0
      ? 'Can you check each step, unit, and assumption once more?'
      : 'Add your working so we can mark it step by step.';
  }

  // Build criterion evaluations concisely (for backward compatibility with tests)
  const criterionEvaluations: CriterionEvaluation[] = rubric.criteria.map((crit, idx) => {
    const chk = checklist[idx];
    return {
      criterionId: crit.id,
      label: crit.label,
      description: crit.description,
      status: chk ? (chk.status === 'got_it' ? 'strong' : 'missing') : 'partial',
      verificationSource: usedDeterministicMath ? 'deterministic_verified' : usedGeminiAnalysis ? 'ai_suggestion' : 'rubric_check',
      findingNote: chk?.note || crit.description,
      evidenceQuote: '',
    };
  });

  const gotCount = checklist.filter((c) => c.status === 'got_it').length;
  const totalCheck = checklist.length;
  const wrongCount = findings.filter((f) => f.verdict === 'incorrect').length;
  const verifiedCorrect = findings.filter((f) => f.verdict === 'correct').length;
  const needsReview = findings.filter((f) => f.verdict === 'uncertain').length;
  const scoreLabel = `${gotCount}/${Math.max(1, totalCheck)}`;
  const scoreSublabel = buildScoreSublabel(gotCount, totalCheck, wrongCount);

  return {
    academicLevel: {
      id: level.id,
      label: level.label,
      depthStandard: level.depthStandard,
      reasoningExpectation: level.reasoningExpectation,
    },
    subject: {
      id: subject.id,
      label: subject.label,
      domain: subject.domain,
      verificationMode: subject.verificationMode,
      honestyNote: subject.honestyNote,
    },
    assessmentType: {
      id: assessmentType.id,
      label: assessmentType.label,
      structureExpectation: assessmentType.structureExpectation,
    },
    questionText: input.questionText,
    rubric,
    findings,
    criterionEvaluations,
    missingPoints,
    strengths,
    checklist,
    misconceptions,
    summary: {
      itemsReviewed: findings.length,
      verifiedCorrect,
      confirmedIssues: wrongCount,
      suggestionsAndPartial: findings.filter((f) => f.verdict === 'partial').length,
      needsReview,
      firstIssueId: firstIssueId || findings.find((f) => f.verdict !== 'correct')?.id || findings[0]?.id || null,
      summaryLine: `${gotCount}/${Math.max(1, totalCheck)} key steps met · ${wrongCount} ${wrongCount === 1 ? 'mistake' : 'mistakes'} spotted`,
      depthAssessmentNote,
      disclaimer: usedDeterministicMath
        ? 'Mathematical steps verified with symbolic math engine.'
        : 'Teacher-style step review.',
      verifiedFinalAnswer,
      scoreLabel,
      scoreSublabel,
      nextQuestion,
    },
    engineTrace: {
      usedDeterministicMath,
      usedGeminiAnalysis,
      usedOfficialRubric: rubric.source === 'official',
      pagesAnalyzed,
    },
  };
}

/**
 * Evaluates a revised written paragraph or conceptual explanation against the previous gap.
 */
export function evaluateWrittenRevision(input: {
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  originalText: string;
  revisedText: string;
  previousIssue: string;
}): {
  improved: boolean;
  status: 'improved' | 'partial' | 'needs_more_depth';
  feedbackEnglish: string;
  feedbackUrdu: string;
  verificationSource: VerificationStatus;
} {
  const revWords = countWords(input.revisedText);
  if (revWords < 2) {
    return {
      improved: false,
      status: 'needs_more_depth',
      feedbackEnglish: 'Write your corrected step or explanation above to recheck it.',
      feedbackUrdu: 'Apna corrected step ya jawab likho taake dobara check kar sakein.',
      verificationSource: 'rubric_check',
    };
  }
  const changed = input.revisedText.trim().toLowerCase() !== input.originalText.trim().toLowerCase();
  if (changed) {
    return {
      improved: true,
      status: 'improved',
      feedbackEnglish: `Updated and noted against: "${input.previousIssue}".`,
      feedbackUrdu: `Update note kar liya hai. Check karo ke "${input.previousIssue}" ab mukammal solve ho gaya hai.`,
      verificationSource: 'rubric_check',
    };
  }
  return {
    improved: false,
    status: 'partial',
    feedbackEnglish: `Make a change addressing: "${input.previousIssue}".`,
    feedbackUrdu: `Is ghalti ko theek karke dobara likho: "${input.previousIssue}".`,
    verificationSource: 'rubric_check',
  };
}
