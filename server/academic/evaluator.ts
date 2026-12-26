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

const GeminiQualitativeOutputSchema = z.object({
  criterionEvaluations: z.array(
    z.object({
      criterionId: z.string(),
      status: z.enum(['strong', 'partial', 'missing', 'needs_review']),
      findingNote: z.string(),
      evidenceQuote: z.string(),
    })
  ),
  itemNotes: z
    .array(
      z.object({
        id: z.string(),
        verdict: z.enum(['correct', 'partial', 'incorrect', 'uncertain']),
        title: z.string(),
        explanation: z.string(),
        evidenceQuote: z.string(),
        correctionDirection: z.string(),
        hintUrdu: z.string(),
        hintEnglish: z.string(),
      })
    )
    .optional(),
  missingPoints: z.array(z.string()),
  strengths: z.array(z.string()),
  depthAssessmentNote: z.string(),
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
    notice: 'Following the marking criteria you supplied. Verify exact wording if transcribed from an exam sheet.',
    criteria,
  };
}

function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function looksLikeQuantitativeStep(item: EvaluationInputItem, subjectSupportsMath: boolean): boolean {
  if (item.kind === 'math_step' || item.kind === 'equation') return true;
  if (!subjectSupportsMath) return false;
  const t = item.originalText.trim();
  if (/[=]/.test(t) && t.length <= 80 && !/[.!?]\s+[A-Z]/.test(t)) return true;
  if (/^[0-9a-zA-Z()+\-*/^.,\s'"'=]+$/.test(t) && t.length <= 60 && /[0-9]/.test(t)) return true;
  return false;
}

function hasUnitsNotation(text: string): boolean {
  return /\b(\d+(?:\.\d+)?\s*(?:m\/s\^?2|m\/s|ms\^-1|kg|g|mg|N|J|kJ|W|kW|V|mV|A|mA|Hz|kHz|MHz|Pa|kPa|MPa|K|°C|C|mol|mol\/L|M|s|sec|min|hr|Ω|ohm|ohms|F|uF|µF|H|mH|rad|deg|°|cm|mm|km|m|L|mL|%))\b/i.test(
    text
  );
}

function hasAssumptionLanguage(text: string): boolean {
  return /\b(assum|neglect|ideal|frictionless|steady[- ]state|linear|valid (?:for|when)|condition|given that|constraint|domain|ceteris paribus|normal(?:ly)? distributed|independent|boundary|limit|approximate|ignoring|negligible|provided that)\b/i.test(
    text
  );
}

function hasCriticalEvaluationLanguage(text: string): boolean {
  return /\b(however|although|limitation|weakness|trade[- ]?off|drawback|uncertainty|error|bias|sensitivity|alternativ|contrast|conversely|despite|furthermore|evidence|nevertheless|critique|compare|whereas|risk|margin of error)\b/i.test(
    text
  );
}

function hasReasoningConnectors(text: string): boolean {
  return /\b(because|therefore|thus|hence|since|implies|leads to|results in|due to|consequently|which means|by substituting|applying|according to|from|so that|shows that)\b/i.test(
    text
  );
}

function hasComplexityOrEdgeCases(text: string): boolean {
  return /\b(O\(|time complexity|space complexity|edge case|empty|null|base case|overflow|zero|negative|boundary|invariant|worst[- ]case|best[- ]case|average[- ]case|recursion|termination)\b/i.test(
    text
  );
}

function isUnsupportedMathTopic(questionText: string): boolean {
  return /(∫|\\int|\bintegrate\b|\bintegration\b|\bantiderivative\b|\bpartial\s+diff|\blaplace\b|\bfourier\b|\beigenvalue\b|\bmatrix\b|\bdeterminant\b|\btheorem\b|\bprove\s+by\s+induction\b|\bcontradiction\b|\bepsilon-delta\b)/i.test(
    questionText
  );
}

/**
 * Checks whether a quoted evidence snippet genuinely exists inside the student's text
 * so an AI examiner cannot fabricate evidence.
 */
function verifyEvidenceQuoteExists(quote: string, fullText: string): boolean {
  const q = quote.trim().toLowerCase().replace(/\s+/g, ' ');
  const f = fullText.toLowerCase().replace(/\s+/g, ' ');
  if (!q || q.length < 4) return false;
  return f.includes(q);
}

export async function evaluateAssessment(
  input: EvaluateAssessmentInput
): Promise<AcademicAssessmentResult> {
  const level = getAcademicLevel(input.academicLevel);
  const subject = getSubjectProfile(input.subject);
  const assessmentType = getAssessmentTypeProfile(input.assessmentType);

  const rubric: AssessmentRubric = input.officialRubricText?.trim()
    ? parseOfficialRubric(input.officialRubricText, input.academicLevel)
    : input.rubric
    ? input.rubric
    : buildProposedRubric(input.academicLevel, input.subject, input.assessmentType);

  const fullStudentText = input.items.map((i) => i.originalText).join('\n');
  const totalWords = countWords(fullStudentText);
  const pagesAnalyzed = Math.max(1, ...input.items.map((i) => i.pageNumber || 1));

  const findings: AcademicFinding[] = [];
  const strengths: string[] = [];
  const missingPoints: string[] = [];
  let usedDeterministicMath = false;
  let usedGeminiAnalysis = false;
  let verifiedFinalAnswer: string | null = null;
  let firstIssueId: string | null = null;

  // 1. Check whether we can apply deterministic symbolic math verification
  const quantItems = input.items.filter((item) =>
    looksLikeQuantitativeStep(item, subject.supportsMathEngine)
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

  if (subject.supportsMathEngine && quantItems.length > 0 && !skipMathForUnsupported) {
    const mathProblemExpr = input.problemExpression?.trim() || input.questionText;
    try {
      const mathRes = markSolution({
        problem: {
          originalText: input.questionText,
          normalizedExpression: mathProblemExpr,
        },
        steps: quantItems.map((q) => ({
          id: q.id,
          originalText: q.originalText,
          normalizedExpression: q.normalizedExpression || q.originalText,
          confidence: q.confidence,
          boundingBox: q.boundingBox,
        })),
      });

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
    } catch {
      usedDeterministicMath = false;
    }
  }

  // 2. Build baseline findings (never overclaiming certainty)
  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    const pageNumber = item.pageNumber || 1;
    const lowConf = item.confidence < 0.72;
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
        criterionId: rubric.criteria[0]?.id || 'crit-alignment',
        criterionLabel: 'Handwriting Verification',
        title: 'Ambiguous handwriting — I cannot verify this step reliably',
        explanation:
          'Recognition confidence is below the grading threshold. Confirm or edit the transcribed line before treating any mark as reliable.',
        evidenceQuote: item.originalText,
        correctionDirection: 'Compare against your original page and correct any misread symbol, sign, or word.',
        hintUrdu: 'Is line ki writing saaf nahi parhi gayi. Pehle original page dekh kar text confirm ya edit karo.',
        hintEnglish: 'This line could not be read reliably. Please verify the exact wording against your original page first.',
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
        confidence: mathCheck.verdict === 'uncertain' ? 0.45 : 0.96,
        criterionId: rubric.criteria[1]?.id || rubric.criteria[0].id,
        criterionLabel: mathCheck.rule,
        title:
          mathCheck.verdict === 'correct'
            ? 'Verified mathematical step'
            : mathCheck.verdict === 'incorrect'
            ? mathCheck.isFirstError
              ? 'First confirmed mathematical error'
              : 'Mathematical error'
            : mathCheck.verdict === 'dependent'
            ? 'Dependent on an earlier mistake'
            : 'I cannot verify this step reliably',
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

    // Topic explicitly outside deterministic checker (e.g. integration, induction proof, prose)
    if (skipMathForUnsupported && looksLikeQuantitativeStep(item, true)) {
      findings.push({
        id: item.id,
        index: i,
        pageNumber,
        originalText: item.originalText,
        normalizedExpression: item.normalizedExpression,
        verdict: 'uncertain',
        verificationSource: 'unverifiable',
        confidence: 0.45,
        criterionId: rubric.criteria[1]?.id || rubric.criteria[0].id,
        criterionLabel: 'Needs Verification',
        title: 'I cannot verify this step reliably',
        explanation:
          'This topic (e.g. integration, formal induction, or advanced symbolic transforms) is outside Marksmith’s deterministic symbolic checker. It is flagged for teacher or rubric review instead of guessed wrong.',
        evidenceQuote: item.originalText,
        correctionDirection: 'Check each rule and sign manually (e.g. constant of integration +C, new exponent divisor, or proof step justification).',
        hintUrdu: 'Yeh calculus/advanced step automatic math checker se bahar hai, is liye isay ghalat guess nahi kiya gaya. Is rule ko carefully check karo — maslan integration mein new power se divide karna aur + C lagana.',
        hintEnglish: 'This step is outside our deterministic checker. Review each rule carefully (such as dividing by the new exponent or stating proof justifications) rather than trusting an unverified mark.',
        isFirstError: false,
        needsReview: true,
        boundingBox: item.boundingBox,
        errorType: 'unsupported_expression',
      });
      continue;
    }

    // Non-deterministic prose/code/report item baseline (flagged clearly as rubric/review)
    findings.push({
      id: item.id,
      index: i,
      pageNumber,
      originalText: item.originalText,
      normalizedExpression: item.normalizedExpression,
      verdict: 'uncertain',
      verificationSource: 'rubric_check',
      confidence: item.confidence,
      criterionId: rubric.criteria[0]?.id || 'crit-alignment',
      criterionLabel: rubric.criteria[0]?.label || 'Content Review',
      title: 'Rubric review item',
      explanation: `Checked structurally against ${level.label}-level ${subject.label} expectations (${assessmentType.label}).`,
      evidenceQuote: item.originalText.slice(0, 140),
      correctionDirection: level.reasoningExpectation,
      hintUrdu: `Is hissay ko ${level.label} standard ke mutabiq check karo: kya tumne wajah aur evidence saaf likha hai?`,
      hintEnglish: `Review this section against ${level.label} standards: have you clearly justified your reasoning with supporting evidence?`,
      isFirstError: false,
      needsReview: true,
      boundingBox: item.boundingBox,
    });
  }

  // 3. Domain & Academic-Level Heuristic Rubric Evaluation
  const criterionEvaluations: CriterionEvaluation[] = rubric.criteria.map((crit) => {
    const labelLow = crit.label.toLowerCase();
    const descLow = crit.description.toLowerCase();

    // Prompt alignment & length depth
    if (/alignment|scope|prompt/.test(labelLow)) {
      if (totalWords >= level.minimumRecommendedWords || usedDeterministicMath) {
        strengths.push(`Submitted work engages the question at a reasonable ${level.label} scope (${pagesAnalyzed} page${pagesAnalyzed > 1 ? 's' : ''}).`);
        return {
          criterionId: crit.id,
          label: crit.label,
          description: crit.description,
          status: usedDeterministicMath ? 'strong' : 'partial',
          verificationSource: usedDeterministicMath ? 'deterministic_verified' : 'rubric_check',
          findingNote: `Contains ${input.items.length} structured item(s) across ${pagesAnalyzed} page(s). Confirm that every sub-part of the prompt is answered.`,
          evidenceQuote: input.items[0]?.originalText.slice(0, 120) || '',
        };
      }
      missingPoints.push(`Depth appears brief for ${level.label} level (${totalWords} words; typically ${level.minimumRecommendedWords}+ words help demonstrate full understanding).`);
      return {
        criterionId: crit.id,
        label: crit.label,
        description: crit.description,
        status: 'partial',
        verificationSource: 'rubric_check',
        findingNote: `Response is concise for ${level.label} expectations (${totalWords} words). Expand your explanation and link it explicitly to the question.`,
        evidenceQuote: input.items[0]?.originalText.slice(0, 120) || '',
      };
    }

    // Accuracy / math / units
    if (/accuracy|steps|units/.test(labelLow)) {
      if (usedDeterministicMath) {
        const wrongCount = [...mathVerdictsById.values()].filter((v) => v.verdict === 'incorrect').length;
        const unitMissing = subject.requiresUnitsHint && !hasUnitsNotation(fullStudentText);
        if (unitMissing) {
          missingPoints.push(`No explicit SI/engineering units detected for a ${subject.label} submission.`);
        }
        return {
          criterionId: crit.id,
          label: crit.label,
          description: crit.description,
          status: wrongCount > 0 ? 'missing' : unitMissing ? 'partial' : 'strong',
          verificationSource: 'deterministic_verified',
          findingNote:
            wrongCount > 0
              ? `Deterministic checker found ${wrongCount} confirmed transformation error(s).${unitMissing ? ' Units also appear missing.' : ''}`
              : `All checked symbolic steps are equivalent.${unitMissing ? ' Add explicit units to complete the scientific answer.' : ''}`,
          evidenceQuote: [...mathVerdictsById.values()].find((v) => v.verdict === 'incorrect')?.evidence || input.items[0]?.originalText.slice(0, 120) || '',
        };
      }
      if (subject.requiresUnitsHint && !hasUnitsNotation(fullStudentText)) {
        missingPoints.push(`Include explicit units in ${subject.label} (${assessmentType.label}) calculations.`);
        return {
          criterionId: crit.id,
          label: crit.label,
          description: crit.description,
          status: 'partial',
          verificationSource: 'rubric_check',
          findingNote: `No standard units were detected in the text. Verify every final and intermediate quantity carries proper units.`,
          evidenceQuote: input.items[0]?.originalText.slice(0, 120) || '',
        };
      }
      return {
        criterionId: crit.id,
        label: crit.label,
        description: crit.description,
        status: 'needs_review',
        verificationSource: 'unverifiable',
        findingNote: `Cannot verify ${subject.label} factual correctness deterministically in offline mode. Use teacher review or configure GEMINI_API_KEY for rubric-assisted feedback.`,
        evidenceQuote: input.items[0]?.originalText.slice(0, 120) || '',
      };
    }

    // Reasoning & missing steps
    if (/reasoning|missing/.test(labelLow)) {
      const hasConn = hasReasoningConnectors(fullStudentText) || input.items.length >= 2;
      if (hasConn) {
        strengths.push('Shows sequential reasoning or connecting explanations between ideas/steps.');
        return {
          criterionId: crit.id,
          label: crit.label,
          description: crit.description,
          status: 'partial',
          verificationSource: 'rubric_check',
          findingNote: `Multiple lines or causal connectors are present. Check that no logical leap is skipped between steps.`,
          evidenceQuote: input.items[Math.min(1, input.items.length - 1)]?.originalText.slice(0, 120) || '',
        };
      }
      missingPoints.push(`Missing explicit justification connecting premise to conclusion (${level.label} expectation).`);
      return {
        criterionId: crit.id,
        label: crit.label,
        description: crit.description,
        status: 'missing',
        verificationSource: 'rubric_check',
        findingNote: `Add brief connecting reasoning (why each step or claim follows from the previous one).`,
        evidenceQuote: input.items[0]?.originalText.slice(0, 120) || '',
      };
    }

    // Assumptions / edge cases / methodology
    if (/assumption|edge|methodolog/.test(labelLow) || /assumption|edge/.test(descLow)) {
      const hasAssump =
        subject.domain === 'computing'
          ? hasComplexityOrEdgeCases(fullStudentText)
          : hasAssumptionLanguage(fullStudentText);
      if (hasAssump) {
        strengths.push(`Mentions explicit assumptions, conditions, or edge-case reasoning.`);
        return {
          criterionId: crit.id,
          label: crit.label,
          description: crit.description,
          status: 'strong',
          verificationSource: 'rubric_check',
          findingNote: `Contains explicit assumption, boundary, or edge-case language appropriate for ${level.label} level.`,
          evidenceQuote: input.items[0]?.originalText.slice(0, 120) || '',
        };
      }
      const msg =
        subject.domain === 'computing'
          ? 'Add explicit time/space complexity and edge cases (empty, zero, negative, or boundary inputs).'
          : level.id === 'masters'
          ? "Master's-level work should justify methodology and make key theoretical/empirical assumptions explicit."
          : 'State the key assumptions or boundary conditions under which your answer holds.';
      missingPoints.push(msg);
      return {
        criterionId: crit.id,
        label: crit.label,
        description: crit.description,
        status: 'missing',
        verificationSource: 'rubric_check',
        findingNote: msg,
        evidenceQuote: '',
      };
    }

    // Critical evaluation & limitations
    if (/critical|limitation/.test(labelLow)) {
      if (hasCriticalEvaluationLanguage(fullStudentText)) {
        strengths.push('Includes evaluative or limitation-aware reasoning.');
        return {
          criterionId: crit.id,
          label: crit.label,
          description: crit.description,
          status: 'strong',
          verificationSource: 'rubric_check',
          findingNote: `Signals critical analysis or limitation awareness. Confirm each critique is supported by evidence.`,
          evidenceQuote: '',
        };
      }
      const msg =
        level.id === 'masters'
          ? "Missing critical evaluation of limitations, uncertainty, trade-offs, or competing interpretations expected at Master's level."
          : 'Add a brief discussion of limitations, error sources, or counter-considerations.';
      missingPoints.push(msg);
      return {
        criterionId: crit.id,
        label: crit.label,
        description: crit.description,
        status: 'missing',
        verificationSource: 'rubric_check',
        findingNote: msg,
        evidenceQuote: '',
      };
    }

    return {
      criterionId: crit.id,
      label: crit.label,
      description: crit.description,
      status: 'needs_review',
      verificationSource: 'unverifiable',
      findingNote: `Manual or AI-assisted domain check recommended for ${subject.label} (${crit.label}).`,
      evidenceQuote: '',
    };
  });

  // 4. Optional Gemini-assisted qualitative deepening (only when GEMINI_API_KEY is configured!)
  let depthAssessmentNote = `Evaluated against ${level.label} expectations for ${subject.label} (${assessmentType.label}). ${
    usedDeterministicMath
      ? 'Quantitative algebraic steps were verified deterministically.'
      : 'Qualitative criteria use structural rubric checks; configure GEMINI_API_KEY for deeper semantic feedback.'
  }`;

  if (hasGeminiKey()) {
    try {
      const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });
      const prompt = `You are a rigorous, fair academic examiner for Marksmith.
Academic Level: ${level.label} (${level.audience})
Depth standard: ${level.depthStandard}
Reasoning expectation: ${level.reasoningExpectation}
Subject: ${subject.label} (${subject.domainFocus})
Assessment type: ${assessmentType.label} (${assessmentType.structureExpectation})
Question / Instructions: ${input.questionText}
Rubric source: ${rubric.source === 'official' ? 'Instructor-supplied' : 'AI-generated proposed framework'}
Rubric criteria:
${rubric.criteria.map((c) => `- [${c.id}] ${c.label}: ${c.description}`).join('\n')}

Student submitted items (verbatim):
${input.items.map((it) => `- [${it.id}] (Page ${it.pageNumber || 1}) ${it.originalText}`).join('\n')}

Strict examiner rules:
1. EVERY evidenceQuote MUST be copied verbatim from the student's text above. If no relevant quote exists, leave evidenceQuote empty.
2. NEVER invent citations, fake originality/plagiarism scores, or fabricate marks/percentages.
3. For Master's-level work, examine methodological justification, assumptions, limitations, evidence quality, and logical consistency.
4. For Computer Science, inspect algorithm logic, edge cases, and complexity.
5. For Physics/Chemistry/Engineering, check laws, units, signs, and assumptions.
6. For Biology/Humanities/English, check terminology, evidence, argument structure, and missing points.
7. Provide concise Roman Urdu hintUrdu and clear English hintEnglish focused on guiding the student without handing out the complete model answer.
8. If something cannot be reliably verified, set status to "needs_review" or verdict to "uncertain".

Return ONLY JSON matching the schema.`;

      const interaction = await ai.interactions.create({
        model: serverConfig.geminiModel,
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              criterionEvaluations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    criterionId: { type: 'string' },
                    status: { type: 'string', enum: ['strong', 'partial', 'missing', 'needs_review'] },
                    findingNote: { type: 'string' },
                    evidenceQuote: { type: 'string' },
                  },
                  required: ['criterionId', 'status', 'findingNote', 'evidenceQuote'],
                },
              },
              itemNotes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    verdict: { type: 'string', enum: ['correct', 'partial', 'incorrect', 'uncertain'] },
                    title: { type: 'string' },
                    explanation: { type: 'string' },
                    evidenceQuote: { type: 'string' },
                    correctionDirection: { type: 'string' },
                    hintUrdu: { type: 'string' },
                    hintEnglish: { type: 'string' },
                  },
                  required: ['id', 'verdict', 'title', 'explanation', 'evidenceQuote', 'correctionDirection', 'hintUrdu', 'hintEnglish'],
                },
              },
              missingPoints: { type: 'array', items: { type: 'string' } },
              strengths: { type: 'array', items: { type: 'string' } },
              depthAssessmentNote: { type: 'string' },
            },
            required: ['criterionEvaluations', 'missingPoints', 'strengths', 'depthAssessmentNote'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '';
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = GeminiQualitativeOutputSchema.safeParse(JSON.parse(cleaned));

      if (parsed.success) {
        usedGeminiAnalysis = true;
        depthAssessmentNote = parsed.data.depthAssessmentNote;

        // Replace non-deterministic criterion evaluations while verifying quotes exist verbatim!
        for (const gemCrit of parsed.data.criterionEvaluations) {
          const idx = criterionEvaluations.findIndex((c) => c.criterionId === gemCrit.criterionId);
          if (idx === -1) continue;
          // Preserve deterministic math accuracy verdict — never let LLM override code!
          if (criterionEvaluations[idx].verificationSource === 'deterministic_verified') continue;

          const quoteVerified = verifyEvidenceQuoteExists(gemCrit.evidenceQuote, fullStudentText);
          criterionEvaluations[idx] = {
            ...criterionEvaluations[idx],
            status: quoteVerified || gemCrit.status === 'missing' ? gemCrit.status : 'needs_review',
            verificationSource: quoteVerified ? 'ai_suggestion' : 'unverifiable',
            findingNote: quoteVerified
              ? gemCrit.findingNote
              : `${gemCrit.findingNote} (Note: referenced quote could not be matched verbatim in the text — verify manually.)`,
            evidenceQuote: quoteVerified ? gemCrit.evidenceQuote : '',
          };
        }

        // Enrich non-deterministic item findings with AI suggestions (never overriding deterministic math!)
        if (parsed.data.itemNotes) {
          for (const note of parsed.data.itemNotes) {
            const fIdx = findings.findIndex((f) => f.id === note.id);
            if (fIdx === -1) continue;
            if (findings[fIdx].verificationSource === 'deterministic_verified') continue;

            const quoteOk = verifyEvidenceQuoteExists(note.evidenceQuote, fullStudentText);
            findings[fIdx] = {
              ...findings[fIdx],
              verdict: quoteOk ? note.verdict : 'uncertain',
              verificationSource: quoteOk ? 'ai_suggestion' : 'unverifiable',
              title: quoteOk ? note.title : 'AI suggestion — verify against paper',
              explanation: quoteOk
                ? note.explanation
                : `${note.explanation} (Could not verify exact quote in transcription.)`,
              evidenceQuote: quoteOk ? note.evidenceQuote : findings[fIdx].originalText.slice(0, 120),
              correctionDirection: note.correctionDirection,
              hintUrdu: note.hintUrdu,
              hintEnglish: note.hintEnglish,
              needsReview: !quoteOk || note.verdict === 'uncertain',
            };
            if (!firstIssueId && quoteOk && (note.verdict === 'incorrect' || note.verdict === 'partial')) {
              firstIssueId = findings[fIdx].id;
            }
          }
        }

        if (parsed.data.missingPoints.length > 0) {
          missingPoints.splice(0, missingPoints.length, ...parsed.data.missingPoints);
        }
        if (parsed.data.strengths.length > 0) {
          strengths.splice(0, strengths.length, ...parsed.data.strengths);
        }
      }
    } catch {
      // Gracefully keep deterministic + rubric baseline without claiming AI ran
    }
  }

  const verifiedCorrect = findings.filter(
    (f) => f.verdict === 'correct' && f.verificationSource === 'deterministic_verified'
  ).length;
  const confirmedIssues = findings.filter(
    (f) => f.verdict === 'incorrect' && f.verificationSource === 'deterministic_verified'
  ).length;
  const suggestionsAndPartial = findings.filter(
    (f) => f.verificationSource === 'ai_suggestion' || f.verdict === 'partial' || f.verdict === 'dependent'
  ).length;
  const needsReview = findings.filter((f) => f.needsReview || f.verdict === 'uncertain').length;

  const summaryParts = [
    `${findings.length} ${findings.length === 1 ? 'item' : 'items'} reviewed across ${pagesAnalyzed} ${pagesAnalyzed === 1 ? 'page' : 'pages'}.`,
  ];
  if (confirmedIssues > 0) {
    summaryParts.push(`${confirmedIssues} confirmed ${confirmedIssues === 1 ? 'error' : 'errors'}.`);
  }
  if (needsReview > 0) {
    summaryParts.push(`${needsReview} ${needsReview === 1 ? 'item needs' : 'items need'} review.`);
  }
  if (missingPoints.length > 0) {
    summaryParts.push(`${missingPoints.length} missing or weak ${missingPoints.length === 1 ? 'point' : 'points'} noted.`);
  }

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
    summary: {
      itemsReviewed: findings.length,
      verifiedCorrect,
      confirmedIssues,
      suggestionsAndPartial,
      needsReview,
      firstIssueId: firstIssueId || findings.find((f) => f.verdict !== 'correct')?.id || findings[0]?.id || null,
      summaryLine: summaryParts.join(' '),
      depthAssessmentNote,
      disclaimer:
        rubric.source === 'official'
          ? 'Evaluated against the rubric criteria you supplied. No invented marks or unverified claims are reported as confirmed.'
          : 'Evaluated using an AI-generated proposed framework — not an official university or board marking scheme. Qualitative findings are labeled separately from deterministically verified math checks.',
      verifiedFinalAnswer,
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
  const origWords = countWords(input.originalText);
  const revWords = countWords(input.revisedText);
  const subject = getSubjectProfile(input.subject);

  if (revWords < 4) {
    return {
      improved: false,
      status: 'needs_more_depth',
      feedbackEnglish: 'Please write a fuller revised response explaining the missing point or correction.',
      feedbackUrdu: 'Apna revised jawab thora wazeh aur mukammal likho taake missing point cover ho sake.',
      verificationSource: 'rubric_check',
    };
  }

  const gainedUnits = subject.requiresUnitsHint && !hasUnitsNotation(input.originalText) && hasUnitsNotation(input.revisedText);
  const gainedReasoning = !hasReasoningConnectors(input.originalText) && hasReasoningConnectors(input.revisedText);
  const gainedAssumptions = !hasAssumptionLanguage(input.originalText) && hasAssumptionLanguage(input.revisedText);
  const gainedCritique = !hasCriticalEvaluationLanguage(input.originalText) && hasCriticalEvaluationLanguage(input.revisedText);
  const gainedComplexity = subject.domain === 'computing' && !hasComplexityOrEdgeCases(input.originalText) && hasComplexityOrEdgeCases(input.revisedText);
  const meaningfullyExpanded = revWords >= origWords + 6;

  const gains: string[] = [];
  if (gainedUnits) gains.push('explicit units');
  if (gainedReasoning) gains.push('causal reasoning connectors');
  if (gainedAssumptions) gains.push('assumptions/conditions');
  if (gainedCritique) gains.push('limitations/critical evaluation');
  if (gainedComplexity) gains.push('complexity or edge cases');
  if (meaningfullyExpanded && gains.length === 0) gains.push('additional detail and explanation');

  if (gains.length > 0) {
    return {
      improved: true,
      status: 'improved',
      feedbackEnglish: `Clear improvement detected (${gains.join(', ')}). Because this is qualitative prose, treat this as a rubric check rather than a confirmed exam grade.`,
      feedbackUrdu: `Achi behtari hai — ab tumhare jawab mein ${gains.join(', ')} nazar aa raha hai. Yeh rubric-based check hai, final teacher confirmation zaroori hai.`,
      verificationSource: 'rubric_check',
    };
  }

  return {
    improved: false,
    status: 'partial',
    feedbackEnglish: `Your revision updates the wording, but still needs stronger coverage of: "${input.previousIssue}". Add explicit reasoning, units, assumptions, or evidence.`,
    feedbackUrdu: `Wording badli hai, magar "${input.previousIssue}" abhi bhi mukammal clear nahi hua. Reason, evidence, ya assumptions mazeed wazeh likho.`,
    verificationSource: 'rubric_check',
  };
}
