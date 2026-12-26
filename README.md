# Marksmith

<p align="left">
  <img src="public/marksmith-logo.jpg" alt="Marksmith logo" width="84" />
</p>

**Know where your thinking goes wrong.**

Upload your handwritten work. Marksmith checks your answers step by step, highlights what's correct, catches mistakes, and shows you exactly what's missing.

## Live App

- **Live App (Google AI Studio):** https://marksmith-app.ai.studio
- **Google AI Studio Project:** https://aistudio.google.com/apps/e2ebe4f2-9cf1-4f19-b79d-b57904fbe316

## Architecture

<p align="center">
  <img src="public/architecture.svg" alt="Marksmith Architecture Diagram" width="100%" />
</p>

## Core Features

- **Photo upload & camera capture:** Capture with rear camera (`facingMode: environment`), upload multiple images, drag-and-drop, reorder, replace, remove, rotate 90°, enhance contrast, and manually adjust 4-corner perspective crops per page.
- **Handwriting extraction & review:** Page-by-page extraction via Google Gemini (`@google/genai`) validated with Zod and automatic format normalization/retry. Students review and edit extracted lines, equations, paragraphs, or code before marking.
- **First-mistake marking:** Hybrid deterministic symbolic checking (`mathjs` / `nerdamer`) combined with Gemini reasoning highlights only the earliest mistake on lined notebook paper with a short, non-spoiling hint.
- **Verified handwritten solution:** Reveals the complete step-by-step solution on dark-blue-ink ruled paper with KaTeX notation and symbolic verification checks (differentiation for integrals, substitution for equations).
- **Interactive Urdu & English voice teacher:** Collapsible **Ask teacher** chat with natural Urdu and English speech playback (`gemini-3.8-flash-tts`, fallback to `gemini-3.8-flash-lite-tts`), browser speech recognition mic input, and silent multi-model fallback on the backend.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, KaTeX, Lucide React
- **Backend:** Node.js, Express 5, TypeScript (`tsx`)
- **Symbolic Math:** `mathjs`, `nerdamer`
- **AI & Voice:** `@google/genai` (Gemini Vision, Chat & `gemini-3.8-flash-tts`), `zod`
- **Security:** Per-IP sliding-window rate limiting, security headers, strict JSON/image validation
- **Testing:** Vitest

## Local Setup

```bash
npm install
cp .env.example .env
```

Optional server-side variables in `.env`:

- `GEMINI_API_KEY` — enables automatic handwriting OCR, step analysis, full solution generation, and Urdu/English voice tutoring.
- `GEMINI_MODEL` — optional model override (defaults to `gemini-3.5-flash-lite` with automatic fallback).
- `NEU_URDU_REALTIME_URL` and `NEU_API_KEY` — optional placeholders for authorized NEU `urdu-realtime-1` beta voice access.
- `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) — optional Redis store for cross-instance persistent visitor counts.

## Running & Testing

```bash
npm run dev        # Runs frontend + API on http://localhost:5173
npm run typecheck  # Type-checks client and server
npm test           # Runs Vitest suite
npm run build      # Builds production frontend and server
```

## Privacy & Known Limitations

- Submission history is stored locally in the browser (`localStorage`); no account is required and images are processed in memory without server-side disk persistence.
- Marksmith does not store raw audio. Speech synthesis runs through server-side Gemini TTS only when requested or enabled.
- Deterministic symbolic verification covers algebraic simplification, linear equations, basic quadratics, rearrangement, and basic differentiation. Complex proofs, hand-drawn diagrams, and compiled code execution use evidence-based review and may be flagged for verification rather than guessed.
- Marksmith does not claim plagiarism or originality detection and never fabricates citations or official exam scores.
