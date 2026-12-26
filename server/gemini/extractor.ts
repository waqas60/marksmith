import { GoogleGenAI } from '@google/genai';
import { hasGeminiKey, serverConfig } from '../env.js';
import { ExtractedProblemSchema, type ExtractedProblem } from '../schemas.js';

export class ExtractionError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'EXTRACTION_FAILED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const EXTRACTION_SYSTEM_PROMPT = `You are a meticulous mathematics handwriting transcription engine for Marksmith.
Your job is ONLY to read and transcribe the handwritten mathematical solution from the photograph—do NOT solve or correct the student's mistakes. Preserve the student's actual written errors faithfully (e.g., if the student wrote "3x = 12 - 6", transcribe "3x = 12 - 6", NOT "3x = 12 + 6").

Return ONLY a single JSON object matching this exact schema:
{
  "problem": {
    "originalText": "string (e.g. Solve 3(x - 2) = 12)",
    "normalizedExpression": "string (ASCII math with explicit * like 3*(x-2)=12)",
    "variable": "string (e.g. x)",
    "taskType": "solve" | "simplify" | "rearrange" | "differentiate" | "unknown"
  },
  "steps": [
    {
      "id": "step-1",
      "originalText": "exact line written by student",
      "normalizedExpression": "normalized ASCII math (e.g. 3*x-6=12)",
      "confidence": 0.0 to 1.0,
      "boundingBox": { "x": 0..1, "y": 0..1, "width": 0..1, "height": 0..1 },
      "ambiguousSymbols": ["optional list of unclear symbols"],
      "note": "optional brief transcription warning"
    }
  ],
  "subject": "algebra" | "linear_equation" | "quadratic_equation" | "rearrangement" | "differentiation" | "unknown",
  "needsStudentReview": boolean,
  "reviewReason": "optional explanation if handwriting is blurry or ambiguous"
}

Rules:
1. Bounding boxes must be normalized fractions (0 to 1) relative to the image width and height.
2. Reading order must match the student's working from top to bottom.
3. If any sign, digit, exponent, or bracket is blurry or ambiguous, lower confidence below 0.72, list it in ambiguousSymbols, and set needsStudentReview to true.
4. Do NOT output markdown code fences or prose outside the JSON object.
5. Never invent missing steps that are not visible on the page.`;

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

export async function extractHandwritingFromImage(imageDataUrl: string): Promise<ExtractedProblem> {
  if (!hasGeminiKey()) {
    throw new ExtractionError(
      'Handwriting extraction requires GEMINI_API_KEY on the server. Add it to .env to analyze photos, or enter/edit steps manually and try our built-in samples.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const { mimeType, base64 } = parseDataUrl(imageDataUrl);
  const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });

  let rawText = '';
  try {
    const interaction = await ai.interactions.create({
      model: serverConfig.geminiModel,
      system_instruction: EXTRACTION_SYSTEM_PROMPT,
      input: [
        {
          type: 'text',
          text: 'Transcribe the math problem and every handwritten step from this photograph. Preserve mistakes exactly as written.',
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
      `Could not read the image with Gemini right now: ${detail}`,
      502,
      'GEMINI_UPSTREAM_ERROR'
    );
  }

  if (!rawText.trim()) {
    throw new ExtractionError(
      'Gemini returned an empty response. Please try a clearer, better-lit photo or enter your steps manually.',
      502,
      'EMPTY_AI_RESPONSE'
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonFences(rawText));
  } catch {
    throw new ExtractionError(
      'The handwriting reader returned malformed JSON. Please retry or review your steps manually.',
      502,
      'INVALID_AI_JSON'
    );
  }

  const validated = ExtractedProblemSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ExtractionError(
      'The handwriting reader returned an unexpected format. Please retry with a clearer photo.',
      502,
      'SCHEMA_VALIDATION_FAILED'
    );
  }

  // Flag student review if any step has low confidence
  const hasUncertainStep = validated.data.steps.some((step) => step.confidence < 0.72);
  return {
    ...validated.data,
    needsStudentReview: validated.data.needsStudentReview || hasUncertainStep,
  };
}

/**
 * Exposed purely for unit testing AI response validation cleanly without hitting network.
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
