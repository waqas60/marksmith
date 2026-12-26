import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { hasGeminiKey, hasNeuVoiceConfig, serverConfig } from './env.js';
import { ExtractionError, extractHandwritingFromImage } from './gemini/extractor.js';
import { markSolution, verifyCorrection } from './math/engine.js';
import { SAMPLE_SHEETS } from './math/samples.js';
import {
  CorrectStepRequestSchema,
  ExtractRequestSchema,
  MarkSolutionRequestSchema,
  TutorHintRequestSchema,
  TutorSessionRequestSchema,
} from './schemas.js';
import { createUrduTutorProvider, NEU_RECORDING_DISCLOSURE } from './tutor/provider.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const tutorProvider = createUrduTutorProvider();

// Accept reasonable base64 image payloads for single-page scans (never persists to disk)
app.use(express.json({ limit: '12mb' }));

// Health & honest capability flags (never exposes secrets)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'marksmith',
    capabilities: {
      geminiHandwritingExtraction: hasGeminiKey(),
      geminiUrduTextTutor: hasGeminiKey(),
      neuUrduRealtimeVoice: hasNeuVoiceConfig(),
      deterministicMathEngine: true,
    },
    disclosure: NEU_RECORDING_DISCLOSURE,
  });
});

// Built-in verified sample sheets
app.get('/api/samples', (_req, res) => {
  res.json({ samples: SAMPLE_SHEETS });
});

// POST /api/scan/extract — Server-side Gemini handwriting extraction
app.post('/api/scan/extract', async (req, res) => {
  const parsed = ExtractRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid image payload.',
      code: 'INVALID_REQUEST',
    });
    return;
  }

  try {
    const extraction = await extractHandwritingFromImage(parsed.data.imageDataUrl);
    res.json({ extraction });
  } catch (err) {
    if (err instanceof ExtractionError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: 'Unexpected error while reading handwritten page.',
      code: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/solution/mark — Deterministic hybrid marking engine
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

// POST /api/solution/correct — Deterministic verification of a corrected step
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

// POST /api/tutor/session — Authorize Urdu tutor session (consent enforced)
app.post('/api/tutor/session', async (req, res) => {
  const parsed = TutorSessionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid tutor session request.',
      details: parsed.error.issues,
      code: 'INVALID_REQUEST',
    });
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

// POST /api/tutor/hint — Socratic Urdu hint (typed fallback or Gemini-assisted)
app.post('/api/tutor/hint', async (req, res) => {
  const parsed = TutorHintRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please enter a short message or question for the Urdu tutor.',
      details: parsed.error.issues,
      code: 'INVALID_REQUEST',
    });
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
        hasNeuVoiceConfig() ? 'configured' : 'not set (typed Urdu fallback active)'
      }`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Marksmith server:', err);
  process.exit(1);
});
