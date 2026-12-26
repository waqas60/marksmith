import { hasGeminiKey } from '../env.js';
import { runGeminiWithFallback } from './router.js';
import { ExtractedProblemSchema, type ExtractedProblem } from '../schemas.js';
import {
  getAcademicLevel,
  getAssessmentTypeProfile,
  getSubjectProfile,
  type AcademicLevelId,
  type AssessmentTypeId,
  type SubjectId,
} from '../academic/catalog.js';

export class ExtractionError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'EXTRACTION_FAILED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const EXTRACTION_SYSTEM_PROMPT = `You are a meticulous academic handwriting and document transcription engine for Marksmith.
Your job is ONLY to read and transcribe the student's actual submission from the page image—do NOT solve, improve, or fix any mistakes. Preserve every error, missing unit, crossed-out assumption, or incomplete line faithfully.

Return ONLY a single JSON object matching this schema:
{
  "problem": {
    "originalText": "string (question or heading visible on this page, or 'Continued from previous page')",
    "normalizedExpression": "string (ASCII math if equation, else plain text)",
    "variable": "optional string",
    "taskType": "solve" | "simplify" | "rearrange" | "differentiate" | "unknown"
  },
  "steps": [
    {
      "id": "step-1",
      "originalText": "exact line, paragraph, equation, or code block written by student",
      "normalizedExpression": "normalized ASCII math if equation/step, else same text",
      "confidence": 0.0 to 1.0,
      "boundingBox": { "x": 0..1, "y": 0..1, "width": 0..1, "height": 0..1 },
      "kind": "math_step" | "text_paragraph" | "code_block" | "equation" | "diagram_note",
      "ambiguousSymbols": ["optional unclear symbols/words"],
      "note": "optional brief transcription warning"
    }
  ],
  "subject": "algebra" | "linear_equation" | "quadratic_equation" | "rearrangement" | "differentiation" | "unknown",
  "needsStudentReview": boolean,
  "reviewReason": "optional explanation if handwriting is blurry or ambiguous"
}

Rules:
1. Bounding boxes must be normalized fractions (0 to 1) relative to page width and height.
2. Preserve exact reading order from top to bottom.
3. For prose essays, lab reports, or written explanations, group coherent sentences/paragraphs cleanly into steps with kind="text_paragraph".
4. For code or pseudocode, preserve indentation/lines with kind="code_block".
5. For diagrams, add a brief description with kind="diagram_note" and lower confidence below 0.72 so the student verifies it.
6. Whenever handwriting, signs, digits, or words are blurry or ambiguous, lower confidence below 0.72 and set needsStudentReview to true.
7. Output JSON only.`;

const JSON_SCHEMA = {
  type: 'object',
  properties: {
    problem: {
      type: 'object',
      properties: {
        originalText: { type: 'string' },
        normalizedExpression: { type: 'string' },
        variable: { type: 'string' },
        taskType: {
          type: 'string',
          enum: ['solve', 'simplify', 'rearrange', 'differentiate', 'unknown'],
        },
      },
      required: ['originalText', 'normalizedExpression'],
    },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          originalText: { type: 'string' },
          normalizedExpression: { type: 'string' },
          confidence: { type: 'number' },
          boundingBox: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
            },
            required: ['x', 'y', 'width', 'height'],
          },
          kind: {
            type: 'string',
            enum: ['math_step', 'text_paragraph', 'code_block', 'equation', 'diagram_note'],
          },
          ambiguousSymbols: { type: 'array', items: { type: 'string' } },
          note: { type: 'string' },
        },
        required: ['id', 'originalText', 'normalizedExpression', 'confidence', 'boundingBox'],
      },
    },
    subject: {
      type: 'string',
      enum: [
        'algebra',
        'linear_equation',
        'quadratic_equation',
        'rearrangement',
        'differentiation',
        'unknown',
      ],
    },
    needsStudentReview: { type: 'boolean' },
    reviewReason: { type: 'string' },
  },
  required: ['problem', 'steps', 'subject', 'needsStudentReview'],
};

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
  if (!match) {
    throw new ExtractionError('Unsupported image format. Please provide a PNG, JPEG, or WebP photo.', 400, 'INVALID_IMAGE');
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, base64: match[2] };
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

function clamp01(val: unknown, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  const scaled = num > 1 && num <= 1000 ? num / 1000 : num;
  return Math.max(0, Math.min(1, scaled));
}

function clampConfidence(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return 0.85;
  const scaled = num > 1 && num <= 100 ? num / 100 : num;
  return Math.max(0, Math.min(1, scaled));
}

const VALID_SUBJECTS = new Set([
  'algebra',
  'linear_equation',
  'quadratic_equation',
  'rearrangement',
  'differentiation',
  'unknown',
]);
const VALID_TASKS = new Set(['solve', 'simplify', 'rearrange', 'differentiate', 'unknown']);
const VALID_KINDS = new Set(['math_step', 'text_paragraph', 'code_block', 'equation', 'diagram_note']);

/**
 * Safely normalizes minor AI formatting quirks (0-1000 bounding boxes, 0-100
 * confidence scores, slightly off enum labels, blank normalizedExpression)
 * before Zod validation so valid readings never get rejected as "unexpected format".
 */
function normalizeExtractionJson(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  const rawProblem = (obj.problem && typeof obj.problem === 'object'
    ? obj.problem
    : {}) as Record<string, unknown>;

  const problemText =
    typeof rawProblem.originalText === 'string' && rawProblem.originalText.trim()
      ? rawProblem.originalText.trim()
      : 'Submitted question';
  const problemNorm =
    typeof rawProblem.normalizedExpression === 'string' && rawProblem.normalizedExpression.trim()
      ? rawProblem.normalizedExpression.trim()
      : problemText;
  const rawTask = typeof rawProblem.taskType === 'string' ? rawProblem.taskType.trim().toLowerCase() : '';

  const rawSteps = Array.isArray(obj.steps) ? obj.steps : [];
  const steps = rawSteps
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s, idx) => {
      const originalText =
        typeof s.originalText === 'string'
          ? s.originalText.trim()
          : typeof s.text === 'string'
          ? s.text.trim()
          : '';
      if (!originalText) return null;
      const normalizedExpression =
        typeof s.normalizedExpression === 'string' && s.normalizedExpression.trim()
          ? s.normalizedExpression.trim()
          : originalText;
      const bb = (s.boundingBox && typeof s.boundingBox === 'object'
        ? s.boundingBox
        : {}) as Record<string, unknown>;
      const rawKind = typeof s.kind === 'string' ? s.kind.trim().toLowerCase() : '';
      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `step-${idx + 1}`,
        originalText,
        normalizedExpression,
        confidence: clampConfidence(s.confidence),
        boundingBox: {
          x: clamp01(bb.x, 0.08),
          y: clamp01(bb.y, Math.min(0.92, 0.08 + idx * 0.06)),
          width: clamp01(bb.width, 0.84),
          height: clamp01(bb.height, 0.06),
        },
        kind: VALID_KINDS.has(rawKind) ? rawKind : 'math_step',
        ambiguousSymbols: Array.isArray(s.ambiguousSymbols)
          ? s.ambiguousSymbols.filter((x): x is string => typeof x === 'string')
          : undefined,
        note: typeof s.note === 'string' && s.note.trim() ? s.note.trim() : undefined,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const rawSubject = typeof obj.subject === 'string' ? obj.subject.trim().toLowerCase() : '';

  return {
    problem: {
      originalText: problemText,
      normalizedExpression: problemNorm,
      variable: typeof rawProblem.variable === 'string' && rawProblem.variable.trim() ? rawProblem.variable.trim() : undefined,
      taskType: VALID_TASKS.has(rawTask) ? rawTask : 'unknown',
    },
    steps,
    subject: VALID_SUBJECTS.has(rawSubject) ? rawSubject : 'unknown',
    needsStudentReview: Boolean(obj.needsStudentReview),
    reviewReason: typeof obj.reviewReason === 'string' && obj.reviewReason.trim() ? obj.reviewReason.trim() : undefined,
  };
}

export async function extractHandwritingFromImage(
  imageDataUrl: string,
  meta?: {
    academicLevel?: AcademicLevelId;
    subject?: SubjectId;
    assessmentType?: AssessmentTypeId;
    pageNumber?: number;
  }
): Promise<ExtractedProblem> {
  if (!hasGeminiKey()) {
    throw new ExtractionError(
      'Automatic page extraction requires GEMINI_API_KEY on the server. Add it to .env to read uploaded photos automatically, or enter/edit the transcribed lines manually.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const { mimeType, base64 } = parseDataUrl(imageDataUrl);
  const levelLabel = meta?.academicLevel ? getAcademicLevel(meta.academicLevel).label : 'Academic';
  const subjectLabel = meta?.subject ? getSubjectProfile(meta.subject).label : 'General';
  const typeLabel = meta?.assessmentType ? getAssessmentTypeProfile(meta.assessmentType).label : 'Written work';
  const pageNum = meta?.pageNumber || 1;

  let lastErr: ExtractionError | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let rawText = '';
    try {
      rawText = await runGeminiWithFallback({
        systemInstruction: EXTRACTION_SYSTEM_PROMPT,
        input: [
          {
            type: 'text',
            text: `Context: ${levelLabel} | ${subjectLabel} | ${typeLabel} | Page ${pageNum}. Transcribe verbatim without fixing mistakes.`,
          },
          {
            type: 'image',
            data: base64,
            mime_type: mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
          },
        ],
        responseFormat: {
          type: 'text',
          mime_type: 'application/json',
          schema: JSON_SCHEMA,
        },
        timeoutMs: 30_000,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unable to read image right now.';
      lastErr = new ExtractionError(
        `Could not read page ${pageNum} right now: ${detail}`,
        502,
        'EXTRACTION_ERROR'
      );
      continue;
    }

    if (!rawText.trim()) {
      lastErr = new ExtractionError(
        `The handwriting reader returned an empty response for page ${pageNum}. Please retry with a clearer photo.`,
        502,
        'EMPTY_AI_RESPONSE'
      );
      continue;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(stripJsonFences(rawText));
    } catch {
      lastErr = new ExtractionError(
        `The handwriting reader returned malformed JSON for page ${pageNum}. Please retry or transcribe manually.`,
        502,
        'INVALID_AI_JSON'
      );
      continue;
    }

    const normalized = normalizeExtractionJson(parsedJson);
    const validated = ExtractedProblemSchema.safeParse(normalized);
    if (!validated.success) {
      console.warn(
        `[extractor] page ${pageNum} validation failed (attempt ${attempt + 1}):`,
        validated.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      );
      lastErr = new ExtractionError(
        `The handwriting reader returned an unexpected format for page ${pageNum}. Please retry with a clearer photo.`,
        502,
        'SCHEMA_VALIDATION_FAILED'
      );
      continue;
    }

    const hasUncertainStep = validated.data.steps.some((step) => step.confidence < 0.72);
    return {
      ...validated.data,
      steps: validated.data.steps.map((s, idx) => ({
        ...s,
        id: `p${pageNum}-s${idx + 1}`,
        pageNumber: pageNum,
      })),
      needsStudentReview: validated.data.needsStudentReview || hasUncertainStep,
    };
  }

  throw (
    lastErr ||
    new ExtractionError(
      `Could not read page ${pageNum} right now. Please retry with a clearer photo.`,
      502,
      'EXTRACTION_ERROR'
    )
  );
}

/**
 * Extracts multiple ordered pages sequentially so page reading order is strictly preserved.
 */
export async function extractMultiplePages(input: {
  pages: Array<{ id: string; pageNumber: number; imageDataUrl: string }>;
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText?: string;
}): Promise<{
  questionText: string;
  items: ExtractedProblem['steps'];
  needsStudentReview: boolean;
  reviewReason?: string;
  pageSummaries: Array<{ pageNumber: number; itemCount: number; needsReview: boolean }>;
}> {
  const ordered = [...input.pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const allItems: ExtractedProblem['steps'] = [];
  const pageSummaries: Array<{ pageNumber: number; itemCount: number; needsReview: boolean }> = [];
  let detectedQuestion = input.questionText?.trim() || '';
  let anyReview = false;
  const reasons: string[] = [];

  for (const page of ordered) {
    const res = await extractHandwritingFromImage(page.imageDataUrl, {
      academicLevel: input.academicLevel,
      subject: input.subject,
      assessmentType: input.assessmentType,
      pageNumber: page.pageNumber,
    });
    if (!detectedQuestion && res.problem.originalText && !/continued from/i.test(res.problem.originalText)) {
      detectedQuestion = res.problem.originalText;
    }
    allItems.push(...res.steps);
    pageSummaries.push({
      pageNumber: page.pageNumber,
      itemCount: res.steps.length,
      needsReview: res.needsStudentReview,
    });
    if (res.needsStudentReview) {
      anyReview = true;
      if (res.reviewReason) reasons.push(`Page ${page.pageNumber}: ${res.reviewReason}`);
    }
  }

  return {
    questionText: detectedQuestion || 'Submitted question',
    items: allItems,
    needsStudentReview: anyReview,
    reviewReason: reasons.length > 0 ? reasons.join(' | ') : undefined,
    pageSummaries,
  };
}

/**
 * Exposed purely for unit testing AI response validation cleanly without network calls.
 */
export function validateExtractionPayload(rawText: string): ExtractedProblem {
  const cleaned = stripJsonFences(rawText);
  const parsed = JSON.parse(cleaned);
  const result = ExtractedProblemSchema.safeParse(parsed);
  if (!result.success) {
    throw new ExtractionError(
      `Invalid AI response payload: ${result.error.issues.map((i) => i.message).join('; ')}`,
      502,
      'SCHEMA_VALIDATION_FAILED'
    );
  }
  return result.data;
}
