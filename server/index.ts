import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  ACADEMIC_LEVELS,
  ASSESSMENT_TYPES,
  buildProposedRubric,
  SUBJECTS,
} from './academic/catalog.js';
import { evaluateAssessment, evaluateWrittenRevision } from './academic/evaluator.js';
import { generateFullSolution } from './solution/full.js';
import { runGeminiWithFallback } from './gemini/router.js';
import { hasGeminiKey, hasNeuVoiceConfig, serverConfig } from './env.js';
import {
  ExtractionError,
  extractHandwritingFromImage,
  extractMultiplePages,
} from './gemini/extractor.js';
import { markSolution, verifyCorrection } from './math/engine.js';
import { createRateLimiter, securityHeaders } from './middleware/security.js';
import { getVisitorCount, recordVisitor } from './visitors.js';
import {
  CorrectStepRequestSchema,
  CorrectWrittenRequestSchema,
  EvaluateAssessmentRequestSchema,
  ExtractPagesRequestSchema,
  ExtractRequestSchema,
  MarkSolutionRequestSchema,
  ProposeRubricRequestSchema,
  TutorHintRequestSchema,
  TutorSessionRequestSchema,
} from './schemas.js';
import { createUrduTutorProvider, NEU_RECORDING_DISCLOSURE } from './tutor/provider.js';
import { synthesizeTutorSpeech } from './tutor/voice.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
const tutorProvider = createUrduTutorProvider();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);

// Rate limiters (per client IP)
const globalApiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 120,
  keyPrefix: 'api',
});
const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: 'ai',
  message: 'You have made several AI requests quickly. Please wait a moment before trying again.',
});
const visitorRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  keyPrefix: 'visitor',
});

app.use('/api', globalApiLimiter);

// Support multi-page base64 submissions in memory (Vercel hard limit is 4.5MB)
app.use(express.json({ limit: process.env.VERCEL ? '4mb' : '40mb' }));

// Health & honest capability flags
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'marksmith',
    capabilities: {
      geminiHandwritingExtraction: hasGeminiKey(),
      geminiAcademicAnalysis: hasGeminiKey(),
      geminiUrduTextTutor: hasGeminiKey(),
      neuUrduRealtimeVoice: hasNeuVoiceConfig(),
      deterministicMathEngine: true,
      multiPageSubmissions: true,
    },
    disclosure: NEU_RECORDING_DISCLOSURE,
  });
});

// Real unique visitor counter (Redis/KV when configured on Vercel, local JSON in dev)
app.get('/api/visitors', async (_req, res) => {
  const result = await getVisitorCount();
  res.setHeader('Cache-Control', 'no-store');
  res.json(result);
});

app.post('/api/visitors/hit', visitorRateLimiter, async (req, res) => {
  const result = await recordVisitor(req.body?.visitorId);
  res.setHeader('Cache-Control', 'no-store');
  res.json(result);
});

// Academic catalog: levels, subjects, assessment types
app.get('/api/catalog', (_req, res) => {
  res.json({
    levels: ACADEMIC_LEVELS,
    subjects: SUBJECTS,
    assessmentTypes: ASSESSMENT_TYPES,
  });
});

// Proposed AI-generated assessment framework (editable before marking)
app.post('/api/rubric/propose', (req, res) => {
  const parsed = ProposeRubricRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rubric proposal request.', code: 'INVALID_REQUEST' });
    return;
  }
  const { academicLevel, subject, assessmentType, officialRubricText } = parsed.data;
  if (officialRubricText?.trim()) {
    const lines = officialRubricText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s\-•*\d.)]+/, '').trim())
      .filter((l) => l.length >= 6);
    res.json({
      rubric: {
        source: 'official',
        title: 'Instructor-supplied rubric',
        notice: 'Following the official criteria you supplied.',
        criteria: (lines.length ? lines.slice(0, 8) : [officialRubricText.trim()]).map((line, i) => ({
          id: `official-${i + 1}`,
          label: line.length > 52 ? `${line.slice(0, 50).trim()}…` : line,
          description: line,
          weightLabel: 'Supplied',
          source: 'official',
          requiredAtLevel: academicLevel,
        })),
      },
    });
    return;
  }
  res.json({ rubric: buildProposedRubric(academicLevel, subject, assessmentType) });
});

// Multi-page extraction preserving reading order
app.post('/api/scan/extract-pages', aiRateLimiter, async (req, res) => {
  const parsed = ExtractPagesRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid pages payload.',
      code: 'INVALID_REQUEST',
    });
    return;
  }
  try {
    const result = await extractMultiplePages(parsed.data);
    res.json({ extraction: result });
  } catch (err) {
    if (err instanceof ExtractionError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Unexpected error while reading pages.', code: 'INTERNAL_ERROR' });
  }
});

// Single-page extraction (preserved)
app.post('/api/scan/extract', aiRateLimiter, async (req, res) => {
  const parsed = ExtractRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid image payload.',
      code: 'INVALID_REQUEST',
    });
    return;
  }
  try {
    const extraction = await extractHandwritingFromImage(parsed.data.imageDataUrl, {
      academicLevel: parsed.data.academicLevel,
      subject: parsed.data.subject,
      assessmentType: parsed.data.assessmentType,
      pageNumber: parsed.data.pageNumber,
    });
    res.json({ extraction });
  } catch (err) {
    if (err instanceof ExtractionError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Unexpected error while reading page.', code: 'INTERNAL_ERROR' });
  }
});

// Unified deep academic evaluation endpoint
app.post('/api/assessment/evaluate', aiRateLimiter, async (req, res) => {
  const parsed = EvaluateAssessmentRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please provide the question, level, subject, assessment type, and at least one line or paragraph.',
      details: parsed.error.issues,
      code: 'INVALID_REQUEST',
    });
    return;
  }
  try {
    const assessment = await evaluateAssessment(parsed.data);
    res.json({ assessment });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to evaluate submission.';
    res.status(500).json({ error: msg, code: 'EVALUATION_ERROR' });
  }
});

// Written / conceptual / analytical revision re-evaluation
app.post('/api/assessment/correct-written', (req, res) => {
  const parsed = CorrectWrittenRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid revision payload.', code: 'INVALID_REQUEST' });
    return;
  }
  const verification = evaluateWrittenRevision(parsed.data);
  res.json({ verification });
});

// Generate step-by-step handwritten solution with backend final-answer verification
app.post('/api/solution/full', aiRateLimiter, async (req, res) => {
  const questionText = typeof req.body?.questionText === 'string' ? req.body.questionText.trim() : '';
  if (questionText.length < 2) {
    res.status(400).json({ error: 'Question is required.', code: 'INVALID_REQUEST' });
    return;
  }
  try {
    const solution = await generateFullSolution(questionText);
    res.json({ solution });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to generate solution right now.';
    res.status(500).json({ error: msg, code: 'SOLUTION_ERROR' });
  }
});

// Check a student's "Try again" attempt with friendly short feedback (no answer spoiled!)
app.post('/api/solution/check-attempt', aiRateLimiter, async (req, res) => {
  const questionText = typeof req.body?.questionText === 'string' ? req.body.questionText.trim() : '';
  const attempt = typeof req.body?.attempt === 'string' ? req.body.attempt.trim() : '';
  const previousWrong = typeof req.body?.previousWrong === 'string' ? req.body.previousWrong.trim() : '';
  if (!questionText || !attempt) {
    res.status(400).json({ error: 'Please enter your attempt first.', code: 'INVALID_REQUEST' });
    return;
  }

  // Try silent Gemini-assisted check for any subject/calculus/prose attempt
  if (hasGeminiKey()) {
    try {
      const raw = await runGeminiWithFallback({
        input: `You are a friendly teacher checking a student's retry attempt.
Question: ${questionText}
Previous wrong step: ${previousWrong}
Student's new attempt: ${attempt}

Return JSON only:
{
  "status": "correct" | "partial" | "wrong",
  "feedback": "1-2 short, warm, encouraging sentences in simple words. Do NOT reveal the final answer if still wrong or partial.",
  "hint": "One tiny next step (empty string if status is correct). Use proper math symbols like ∫, eˣ, x²."
}`,
        responseFormat: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['correct', 'partial', 'wrong'] },
              feedback: { type: 'string' },
              hint: { type: 'string' },
            },
            required: ['status', 'feedback', 'hint'],
          },
        },
        timeoutMs: 20_000,
      });
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = JSON.parse(cleaned) as { status: 'correct' | 'partial' | 'wrong'; feedback: string; hint: string };
      res.json({ result: parsed });
      return;
    } catch {
      // Fall through cleanly
    }
  }

  res.json({
    result: {
      status: attempt.toLowerCase() !== previousWrong.toLowerCase() ? 'partial' : 'wrong',
      feedback: 'Good effort! Compare your step carefully against the hint above.',
      hint: 'Check each rule or sign one step at a time.',
    },
  });
});

// Deterministic math marking (preserved)
app.post('/api/solution/mark', (req, res) => {
  const parsed = MarkSolutionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please provide a problem statement and at least one step to mark.',
      details: parsed.error.issues,
      code: 'INVALID_REQUEST',
    });
    return;
  }
  try {
    const result = markSolution(parsed.data);
    res.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to mark solution.';
    res.status(500).json({ error: message, code: 'MARKING_ERROR' });
  }
});

// Deterministic step correction (preserved)
app.post('/api/solution/correct', (req, res) => {
  const parsed = CorrectStepRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid correction request.',
      details: parsed.error.issues,
      code: 'INVALID_REQUEST',
    });
    return;
  }
  try {
    const verification = verifyCorrection(parsed.data);
    res.json({ verification });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to verify correction.';
    res.status(500).json({ error: message, code: 'CORRECTION_ERROR' });
  }
});

// Bilingual Urdu/English tutor session
app.post('/api/tutor/session', async (req, res) => {
  const parsed = TutorSessionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid tutor session request.', code: 'INVALID_REQUEST' });
    return;
  }
  try {
    const session = await tutorProvider.startSession(
      {
        problemText: parsed.data.problemText,
        verifiedSteps: parsed.data.verifiedSteps,
        incorrectStep: parsed.data.incorrectStep,
        mathematicalRule: parsed.data.mathematicalRule,
        correctionDirection: parsed.data.correctionDirection,
        errorType: parsed.data.errorType,
        language: parsed.data.language,
        academicLevel: parsed.data.academicLevel,
        subjectLabel: parsed.data.subjectLabel,
      },
      parsed.data.consentAccepted,
      parsed.data.mode
    );
    res.json({ session });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to start tutor session.';
    res.status(500).json({ error: message, code: 'TUTOR_SESSION_ERROR' });
  }
});

// Bilingual Urdu/English tutor voice synthesis (Gemini 3.8 TTS, no raw audio stored)
app.post('/api/tutor/speak', aiRateLimiter, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const language = req.body?.language === 'english' ? 'english' : 'urdu';
  if (!text || text.length > 900) {
    res.status(400).json({ error: 'Invalid speech text.', code: 'INVALID_REQUEST' });
    return;
  }
  try {
    const audio = await synthesizeTutorSpeech(text, language);
    res.json(audio);
  } catch {
    res.status(503).json({ error: 'Voice unavailable right now.', code: 'VOICE_UNAVAILABLE' });
  }
});

// Bilingual Urdu/English tutor hint
app.post('/api/tutor/hint', aiRateLimiter, async (req, res) => {
  const parsed = TutorHintRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a short message for the tutor.', code: 'INVALID_REQUEST' });
    return;
  }
  try {
    const hint = await tutorProvider.generateHint(
      {
        problemText: parsed.data.problemText,
        verifiedSteps: parsed.data.verifiedSteps,
        incorrectStep: parsed.data.incorrectStep,
        mathematicalRule: parsed.data.mathematicalRule,
        correctionDirection: parsed.data.correctionDirection,
        errorType: parsed.data.errorType,
        language: parsed.data.language,
        academicLevel: parsed.data.academicLevel,
        subjectLabel: parsed.data.subjectLabel,
      },
      parsed.data.studentMessage,
      parsed.data.turnNumber,
      parsed.data.history
    );
    res.json({ hint });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate hint.';
    res.status(500).json({ error: message, code: 'TUTOR_HINT_ERROR' });
  }
});

// Friendly JSON error handler (payload too large, malformed JSON, unexpected errors)
app.use((err: { status?: number; type?: string; message?: string }, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      error: 'Uploaded image is too large. Please try a smaller or cropped photo.',
      code: 'PAYLOAD_TOO_LARGE',
    });
    return;
  }
  if (err?.type === 'entity.parse.failed' || err?.status === 400) {
    res.status(400).json({
      error: 'Invalid JSON request body.',
      code: 'INVALID_JSON',
    });
    return;
  }
  res.status(500).json({
    error: 'Something went wrong on the server. Please try again.',
    code: 'INTERNAL_ERROR',
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: serverConfig.host },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, '../../dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(serverConfig.port, serverConfig.host, () => {
    console.log(
      `Marksmith running at http://localhost:${serverConfig.port} (bound to ${serverConfig.host})`
    );
    console.log(
      `Capabilities: Gemini=${hasGeminiKey() ? 'configured' : 'not set'}, NEU Voice=${
        hasNeuVoiceConfig() ? 'configured' : 'not set (typed Urdu/English fallback active)'
      }`
    );
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start Marksmith server:', err);
    process.exit(1);
  });
}

export default app;
