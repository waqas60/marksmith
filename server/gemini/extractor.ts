import { GoogleGenAI } from '@google/genai';
import { hasGeminiKey, serverConfig } from '../env.js';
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
  const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });
  const levelLabel = meta?.academicLevel ? getAcademicLevel(meta.academicLevel).label : 'Academic';
  const subjectLabel = meta?.subject ? getSubjectProfile(meta.subject).label : 'General';
  const typeLabel = meta?.assessmentType ? getAssessmentTypeProfile(meta.assessmentType).label : 'Written work';
  const pageNum = meta?.pageNumber || 1;

  let rawText = '';
  try {
    const interaction = await ai.interactions.create({
      model: serverConfig.geminiModel,
      system_instruction: EXTRACTION_SYSTEM_PROMPT,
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
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: JSON_SCHEMA,
      },
      store: false,
    });

    rawText = interaction.output_text ?? '';
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown Gemini API error';
    throw new ExtractionError(
      `Could not read page ${pageNum} with Gemini right now: ${detail}`,
      502,
      'GEMINI_UPSTREAM_ERROR'
    );
  }

  if (!rawText.trim()) {
    throw new ExtractionError(
      `Gemini returned an empty response for page ${pageNum}. Try a clearer photo or enter text manually.`,
      502,
      'EMPTY_AI_RESPONSE'
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonFences(rawText));
  } catch {
    throw new ExtractionError(
      `The handwriting reader returned malformed JSON for page ${pageNum}. Please retry or transcribe manually.`,
      502,
      'INVALID_AI_JSON'
    );
  }

  const validated = ExtractedProblemSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ExtractionError(
      `The handwriting reader returned an unexpected format for page ${pageNum}. Please retry with a clearer photo.`,
      502,
      'SCHEMA_VALIDATION_FAILED'
    );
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
